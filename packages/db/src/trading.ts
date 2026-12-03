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
  type CopyMode,
  type CopySettingsInput,
  type PositionState,
  type TradeSide,
} from "@socialtrade/core";
import { all, insert, insertMany, one, run, transaction } from "./client";

export type Owner = { traderId: number } | { userId: number };

function ownerCol(owner: Owner): ["trader_id" | "user_id", number] {
  return "traderId" in owner ? ["trader_id", owner.traderId] : ["user_id", owner.userId];
}

export function loadPosition(owner: Owner, tokenId: number): PositionState {
  const [col, id] = ownerCol(owner);
  const row = one<PositionState>(
    `select quantity, avg_cost as avgCost, realized_pnl as realizedPnl from positions where ${col} = ? and token_id = ?`,
    id,
    tokenId,
  );
  return row ? { quantity: row.quantity, avgCost: row.avgCost, realizedPnl: row.realizedPnl } : emptyPosition();
}

export function savePosition(owner: Owner, tokenId: number, p: PositionState, at = Date.now()): void {
  const [col, id] = ownerCol(owner);
  const updated = run(
    `update positions set quantity = ?, avg_cost = ?, realized_pnl = ?, updated_at = ? where ${col} = ? and token_id = ?`,
    p.quantity,
    p.avgCost,
    p.realizedPnl,
    at,
    id,
    tokenId,
  );
  if (updated.changes === 0) {
    insert("positions", { [col]: id, token_id: tokenId, quantity: p.quantity, avg_cost: p.avgCost, realized_pnl: p.realizedPnl, updated_at: at });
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
export async function placeUserTrade(input: {
  userId: number;
  tokenId: number;
  side: TradeSide;
  notional?: number;
  quantity?: number;
}): Promise<ExecutedTrade> {
  return transaction(() => {
    const user = one<{ id: number; cash: number }>(`select id, cash_balance as cash from users where id = ?`, input.userId);
    const token = one<{ id: number; price: number }>(`select id, last_price as price from tokens where id = ?`, input.tokenId);
    if (!user || !token) throw new TradeError("invalid_amount", "Unknown user or token");
    const position = loadPosition({ userId: user.id }, token.id);
    const quantity = input.side === "sell" && input.quantity !== undefined ? Math.min(input.quantity, position.quantity) : input.quantity;
    const r = executePaperTrade({ side: input.side, cash: user.cash, position, price: token.price, notional: input.notional, quantity });
    const now = Date.now();
    run(`update users set cash_balance = ? where id = ?`, r.cash, user.id);
    savePosition({ userId: user.id }, token.id, r.position, now);
    const id = insert("trades", {
      user_id: user.id,
      token_id: token.id,
      side: input.side,
      quantity: r.quantity,
      price: token.price,
      notional: r.notional,
      realized_pnl: r.realizedPnl,
      source: "manual",
      created_at: now,
    });
    return { id, side: input.side, tokenId: token.id, quantity: r.quantity, price: token.price, notional: r.notional, realizedPnl: r.realizedPnl };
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
  createdAt: number;
}

interface CopySettingsRow {
  id: number;
  userId: number;
  enabled: number;
  mode: CopyMode;
  fixedAmount: number;
  percent: number;
  maxPerTrade: number | null;
  copySells: number;
}

/**
 * Fan a trader's trade out to users: notify followers and mirror it into the
 * paper portfolio of anyone with copy trading enabled for that trader.
 * Call inside a transaction.
 */
export function propagateTraderTrade(src: SourceTrade): { copied: number; skipped: number } {
  const verb = src.side === "buy" ? "bought" : "sold";
  const now = src.createdAt;
  const settingsRows = all<CopySettingsRow>(
    `select id, user_id as userId, enabled, mode, fixed_amount as fixedAmount, percent, max_per_trade as maxPerTrade, copy_sells as copySells
     from copy_settings where trader_id = ? and enabled = 1`,
    src.traderId,
  );
  const copiers = new Set(settingsRows.map((s) => s.userId));

  // Plain follower notifications (copiers get a copy notification instead).
  const followers = all<{ userId: number }>(`select user_id as userId from follows where trader_id = ?`, src.traderId);
  insertMany(
    "notifications",
    followers
      .filter((f) => !copiers.has(f.userId))
      .map((f) => ({
        user_id: f.userId,
        type: "trader_trade",
        trader_id: src.traderId,
        trade_id: src.id,
        title: `@${src.traderHandle} ${verb} $${src.tokenSymbol}`,
        body: `${formatUsd(src.notional)} at ${formatPrice(src.price)}`,
        created_at: now,
      })),
  );

  let copied = 0;
  let skipped = 0;
  for (const s of settingsRows) {
    const settings: CopySettingsInput = {
      enabled: Boolean(s.enabled),
      mode: s.mode,
      fixedAmount: s.fixedAmount,
      percent: s.percent,
      maxPerTrade: s.maxPerTrade,
      copySells: Boolean(s.copySells),
    };
    const user = one<{ id: number; cash: number }>(`select id, cash_balance as cash from users where id = ?`, s.userId);
    if (!user) continue;
    const owner = { userId: user.id };
    const position = loadPosition(owner, src.tokenId);

    let result: ReturnType<typeof executePaperTrade> | null = null;
    let skipReason: string | null = null;
    let silent = false;
    if (src.side === "buy") {
      const d = sizeCopyBuy({ settings, traderNotional: src.notional, price: src.price, availableCash: user.cash });
      if (d.action === "execute") {
        result = executePaperTrade({ side: "buy", cash: user.cash, position, price: src.price, notional: d.notional });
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
        result = executePaperTrade({ side: "sell", cash: user.cash, position, price: src.price, quantity: d.quantity });
      } else {
        skipReason = describeSkipReason(d.reason);
        silent = d.reason === "no_position";
      }
    }

    if (result) {
      run(`update users set cash_balance = ? where id = ?`, result.cash, user.id);
      savePosition(owner, src.tokenId, result.position, now);
      const tradeId = insert("trades", {
        user_id: user.id,
        token_id: src.tokenId,
        side: src.side,
        quantity: result.quantity,
        price: src.price,
        notional: result.notional,
        realized_pnl: result.realizedPnl,
        source: "copy",
        copied_from_trade_id: src.id,
        copy_settings_id: s.id,
        created_at: now,
      });
      insert("notifications", {
        user_id: user.id,
        type: "copy_executed",
        trader_id: src.traderId,
        trade_id: tradeId,
        title: `Copied @${src.traderHandle}: ${verb} $${src.tokenSymbol}`,
        body: `${formatQty(result.quantity)} ${src.tokenSymbol} for ${formatUsd(result.notional)}${
          result.realizedPnl !== null ? ` (PnL ${formatUsd(result.realizedPnl, { sign: true })})` : ""
        }`,
        created_at: now,
      });
      copied++;
    } else if (skipReason && !silent) {
      insert("notifications", {
        user_id: user.id,
        type: "copy_skipped",
        trader_id: src.traderId,
        trade_id: src.id,
        title: `Skipped copying @${src.traderHandle} ${verb} $${src.tokenSymbol}`,
        body: skipReason,
        created_at: now,
      });
      skipped++;
    }
  }
  return { copied, skipped };
}

/** Persist a simulated trader's trade and propagate it. Call inside a transaction. */
export function recordTraderTrade(t: {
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
  createdAt?: number;
}): number {
  const now = t.createdAt ?? Date.now();
  run(`update traders set cash_balance = ? where id = ?`, t.cashAfter, t.traderId);
  savePosition({ traderId: t.traderId }, t.tokenId, t.positionAfter, now);
  const id = insert("trades", {
    trader_id: t.traderId,
    token_id: t.tokenId,
    side: t.side,
    quantity: t.quantity,
    price: t.price,
    notional: t.notional,
    realized_pnl: t.realizedPnl,
    source: "sim",
    created_at: now,
  });
  propagateTraderTrade({
    id,
    traderId: t.traderId,
    traderHandle: t.traderHandle,
    tokenId: t.tokenId,
    tokenSymbol: t.tokenSymbol,
    side: t.side,
    quantity: t.quantity,
    price: t.price,
    notional: t.notional,
    quantityBefore: t.quantityBefore,
    createdAt: now,
  });
  return id;
}
