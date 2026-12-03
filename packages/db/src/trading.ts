import {
  describeSkipReason,
  emptyPosition,
  executePaperTrade,
  formatPrice,
  formatQty,
  formatUsd,
  sizeCopyBuy,
  sizeCopySell,
  TradeError,
  type CopySettingsInput,
  type PositionState,
  type TradeSide,
} from "@socialtrade/core";
import { and, eq } from "drizzle-orm";
import type { Db } from "./client";
import { copySettings, follows, notifications, positions, tokens, trades, traders, users } from "./schema";

/** A transaction handle or the root db; both expose the same query API. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0] | Db;

export type Owner = { traderId: number } | { userId: number };

function ownerWhere(owner: Owner, tokenId: number) {
  return "traderId" in owner
    ? and(eq(positions.traderId, owner.traderId), eq(positions.tokenId, tokenId))
    : and(eq(positions.userId, owner.userId), eq(positions.tokenId, tokenId));
}

export async function loadPosition(tx: Tx, owner: Owner, tokenId: number): Promise<PositionState> {
  const [row] = await tx.select().from(positions).where(ownerWhere(owner, tokenId)).for("update");
  return row ? { quantity: row.quantity, avgCost: row.avgCost, realizedPnl: row.realizedPnl } : emptyPosition();
}

export async function savePosition(tx: Tx, owner: Owner, tokenId: number, p: PositionState): Promise<void> {
  const updated = await tx
    .update(positions)
    .set({ quantity: p.quantity, avgCost: p.avgCost, realizedPnl: p.realizedPnl, updatedAt: new Date() })
    .where(ownerWhere(owner, tokenId))
    .returning({ id: positions.id });
  if (updated.length === 0) {
    await tx.insert(positions).values({
      ...("traderId" in owner ? { traderId: owner.traderId } : { userId: owner.userId }),
      tokenId,
      quantity: p.quantity,
      avgCost: p.avgCost,
      realizedPnl: p.realizedPnl,
    });
  }
}

export interface ExecutedTrade {
  id: number;
  side: TradeSide;
  tokenId: number;
  quantity: number;
  price: number;
  notional: number;
  realizedPnl: number | null;
}

/** Manual paper trade by a user at the token's latest price. */
export async function placeUserTrade(
  db: Db,
  input: { userId: number; tokenId: number; side: TradeSide; notional?: number; quantity?: number },
): Promise<ExecutedTrade> {
  return db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, input.userId)).for("update");
    const [token] = await tx.select().from(tokens).where(eq(tokens.id, input.tokenId));
    if (!user || !token) throw new TradeError("invalid_amount", "Unknown user or token");
    const position = await loadPosition(tx, { userId: user.id }, token.id);
    const quantity = input.side === "sell" && input.quantity !== undefined ? Math.min(input.quantity, position.quantity) : input.quantity;
    const r = executePaperTrade({
      side: input.side,
      cash: user.cashBalance,
      position,
      price: token.lastPrice,
      notional: input.notional,
      quantity,
    });
    await tx.update(users).set({ cashBalance: r.cash }).where(eq(users.id, user.id));
    await savePosition(tx, { userId: user.id }, token.id, r.position);
    const [row] = await tx
      .insert(trades)
      .values({
        userId: user.id,
        tokenId: token.id,
        side: input.side,
        quantity: r.quantity,
        price: token.lastPrice,
        notional: r.notional,
        realizedPnl: r.realizedPnl,
        source: "manual",
      })
      .returning({ id: trades.id });
    return { id: row!.id, side: input.side, tokenId: token.id, quantity: r.quantity, price: token.lastPrice, notional: r.notional, realizedPnl: r.realizedPnl };
  });
}

export interface SourceTrade {
  id: number;
  traderId: number;
  traderHandle: string;
  tokenId: number;
  tokenSymbol: string;
  side: TradeSide;
  quantity: number;
  price: number;
  notional: number;
  /** Trader's holding before the trade (for proportional sell mirroring). */
  quantityBefore: number;
}

/**
 * Fan a trader's trade out to users: notify followers and mirror it into the
 * paper portfolio of anyone with copy trading enabled for that trader.
 */
export async function propagateTraderTrade(tx: Tx, src: SourceTrade): Promise<{ copied: number; skipped: number }> {
  const verb = src.side === "buy" ? "bought" : "sold";
  const settingsRows = await tx
    .select()
    .from(copySettings)
    .where(and(eq(copySettings.traderId, src.traderId), eq(copySettings.enabled, true)));
  const copiers = new Set(settingsRows.map((s) => s.userId));

  // Plain follower notifications (copiers get a copy notification instead).
  const followerRows = await tx.select({ userId: follows.userId }).from(follows).where(eq(follows.traderId, src.traderId));
  const plain = followerRows.filter((f) => !copiers.has(f.userId));
  if (plain.length > 0) {
    await tx.insert(notifications).values(
      plain.map((f) => ({
        userId: f.userId,
        type: "trader_trade" as const,
        traderId: src.traderId,
        tradeId: src.id,
        title: `@${src.traderHandle} ${verb} $${src.tokenSymbol}`,
        body: `${formatUsd(src.notional)} at ${formatPrice(src.price)}`,
      })),
    );
  }

  let copied = 0;
  let skipped = 0;
  for (const s of settingsRows) {
    const settings: CopySettingsInput = {
      enabled: s.enabled,
      mode: s.mode,
      fixedAmount: s.fixedAmount,
      percent: s.percent,
      maxPerTrade: s.maxPerTrade,
      copySells: s.copySells,
    };
    const [user] = await tx.select().from(users).where(eq(users.id, s.userId)).for("update");
    if (!user) continue;
    const owner = { userId: user.id };
    const position = await loadPosition(tx, owner, src.tokenId);

    let result: ReturnType<typeof executePaperTrade> | null = null;
    let skipReason: string | null = null;
    let silent = false;
    if (src.side === "buy") {
      const d = sizeCopyBuy({ settings, traderNotional: src.notional, price: src.price, availableCash: user.cashBalance });
      if (d.action === "execute") {
        result = executePaperTrade({ side: "buy", cash: user.cashBalance, position, price: src.price, notional: d.notional });
      } else {
        skipReason = describeSkipReason(d.reason);
      }
    } else {
      const d = sizeCopySell({
        settings,
        traderQuantityBefore: src.quantityBefore,
        traderQuantitySold: src.quantity,
        followerQuantity: position.quantity,
      });
      if (d.action === "execute") {
        result = executePaperTrade({ side: "sell", cash: user.cashBalance, position, price: src.price, quantity: d.quantity });
      } else {
        skipReason = describeSkipReason(d.reason);
        silent = d.reason === "no_position";
      }
    }

    if (result) {
      await tx.update(users).set({ cashBalance: result.cash }).where(eq(users.id, user.id));
      await savePosition(tx, owner, src.tokenId, result.position);
      const [row] = await tx
        .insert(trades)
        .values({
          userId: user.id,
          tokenId: src.tokenId,
          side: src.side,
          quantity: result.quantity,
          price: src.price,
          notional: result.notional,
          realizedPnl: result.realizedPnl,
          source: "copy",
          copiedFromTradeId: src.id,
          copySettingsId: s.id,
        })
        .returning({ id: trades.id });
      await tx.insert(notifications).values({
        userId: user.id,
        type: "copy_executed",
        traderId: src.traderId,
        tradeId: row!.id,
        title: `Copied @${src.traderHandle}: ${src.side === "buy" ? "bought" : "sold"} $${src.tokenSymbol}`,
        body: `${formatQty(result.quantity)} ${src.tokenSymbol} for ${formatUsd(result.notional)}${
          result.realizedPnl !== null ? ` (PnL ${formatUsd(result.realizedPnl, { sign: true })})` : ""
        }`,
      });
      copied++;
    } else if (skipReason && !silent) {
      await tx.insert(notifications).values({
        userId: user.id,
        type: "copy_skipped",
        traderId: src.traderId,
        tradeId: src.id,
        title: `Skipped copying @${src.traderHandle} ${verb} $${src.tokenSymbol}`,
        body: skipReason,
      });
      skipped++;
    }
  }
  return { copied, skipped };
}

/** Persist a simulated trader's trade and propagate it. */
export async function recordTraderTrade(
  tx: Tx,
  t: {
    traderId: number;
    traderHandle: string;
    tokenId: number;
    tokenSymbol: string;
    side: TradeSide;
    quantity: number;
    price: number;
    notional: number;
    realizedPnl: number | null;
    quantityBefore: number;
    cashAfter: number;
    positionAfter: PositionState;
    createdAt?: Date;
  },
): Promise<number> {
  await tx.update(traders).set({ cashBalance: t.cashAfter }).where(eq(traders.id, t.traderId));
  await savePosition(tx, { traderId: t.traderId }, t.tokenId, t.positionAfter);
  const [row] = await tx
    .insert(trades)
    .values({
      traderId: t.traderId,
      tokenId: t.tokenId,
      side: t.side,
      quantity: t.quantity,
      price: t.price,
      notional: t.notional,
      realizedPnl: t.realizedPnl,
      source: "sim",
      ...(t.createdAt ? { createdAt: t.createdAt } : {}),
    })
    .returning({ id: trades.id });
  await propagateTraderTrade(tx, {
    id: row!.id,
    traderId: t.traderId,
    traderHandle: t.traderHandle,
    tokenId: t.tokenId,
    tokenSymbol: t.tokenSymbol,
    side: t.side,
    quantity: t.quantity,
    price: t.price,
    notional: t.notional,
    quantityBefore: t.quantityBefore,
  });
  return row!.id;
}

