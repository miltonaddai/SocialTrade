import {
  emptyPosition,
  executePaperTrade,
  formatPrice,
  formatQty,
  formatUsd,
  sizeCopyBuy,
  sizeCopySell,
  type CopySettingsInput,
  type PositionState,
} from "@socialtrade/core";
import {
  COMMENT_SNIPPETS,
  createRng,
  DEMO_USER_SEED,
  fakeAddress,
  pick,
  simulateHistory,
  TOKEN_SEEDS,
  TRADER_SEEDS,
  type SimTick,
} from "@socialtrade/mock-data";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "../client";
import {
  candles,
  comments,
  copySettings,
  follows,
  likes,
  notifications,
  positions,
  priceTicks,
  simState,
  tokens,
  traderSnapshots,
  trades,
  traders,
  users,
} from "../schema";

export const SEED = "socialtrade-demo-v1";
const HISTORY_DAYS = 8;
const FOLLOWED = ["MockWhale", "demo_trader_01", "SampleSniper", "demo_trader_03", "DummyAlpha"];
const COPIED: Record<string, CopySettingsInput> = {
  MockWhale: { enabled: true, mode: "fixed", fixedAmount: 250, percent: 10, maxPerTrade: 500, copySells: true },
  demo_trader_01: { enabled: true, mode: "percent", fixedAmount: 100, percent: 5, maxPerTrade: 400, copySells: true },
};
const COPY_WINDOW_HOURS = 36;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function priceAt(ticks: SimTick[], tokenId: number, at: number): number {
  let p = 0;
  for (const t of ticks) {
    if (t.tokenId !== tokenId) continue;
    if (t.ts.getTime() > at) break;
    p = t.price;
  }
  return p;
}

async function main() {
  const db = getDb();
  const started = Date.now();
  const end = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const start = new Date(end.getTime() - HISTORY_DAYS * 86_400_000);

  console.log("Clearing existing data ...");
  await db.execute(sql`truncate table notifications, comments, likes, follows, positions, copy_settings, trades,
    trader_snapshots, candles, price_ticks, sim_state, users, traders, tokens restart identity cascade`);

  const tokenRows = await db
    .insert(tokens)
    .values(
      TOKEN_SEEDS.map((t, i) => ({
        symbol: t.symbol,
        name: t.name,
        description: t.description,
        contractAddress: fakeAddress("MOCK", i + 1),
        color: t.color,
        initialPrice: t.initialPrice,
        anchorPrice: t.initialPrice,
        volatility: t.volatility,
        lastPrice: t.initialPrice,
      })),
    )
    .returning();
  const traderRows = await db
    .insert(traders)
    .values(
      TRADER_SEEDS.map((t, i) => ({
        handle: t.handle,
        displayName: t.displayName,
        bio: t.bio,
        avatarSeed: t.handle,
        wallet: fakeAddress("DEMO", i + 1),
        style: t.style,
        activity: t.activity,
        skill: t.skill,
        risk: t.risk,
        baseFollowers: t.baseFollowers,
        cashBalance: t.startingBalance,
        startingBalance: t.startingBalance,
        createdAt: start,
      })),
    )
    .returning();
  const [user] = await db
    .insert(users)
    .values({
      handle: DEMO_USER_SEED.handle,
      displayName: DEMO_USER_SEED.displayName,
      bio: DEMO_USER_SEED.bio,
      avatarSeed: DEMO_USER_SEED.handle,
      cashBalance: DEMO_USER_SEED.startingBalance,
      startingBalance: DEMO_USER_SEED.startingBalance,
      isDemo: true,
    })
    .returning();
  if (!user) throw new Error("Failed to create demo user");

  console.log(`Simulating ${HISTORY_DAYS} days of market history ...`);
  const symbolOf = new Map(tokenRows.map((t) => [t.id, t.symbol]));
  const handleOf = new Map(traderRows.map((t) => [t.id, t.handle]));
  const history = simulateHistory({
    seed: SEED,
    start,
    end,
    tokens: tokenRows.map((t, i) => ({ ...TOKEN_SEEDS[i]!, id: t.id })),
    traders: traderRows.map((t, i) => ({ ...TRADER_SEEDS[i]!, id: t.id })),
  });

  for (const c of chunks(history.ticks, 5000)) await db.insert(priceTicks).values(c);
  for (const c of chunks(history.candles, 4000)) await db.insert(candles).values(c);
  for (const c of chunks(history.snapshots, 5000)) await db.insert(traderSnapshots).values(c);
  for (const t of tokenRows) {
    await db
      .update(tokens)
      .set({ lastPrice: history.prices.get(t.id)!, anchorPrice: history.anchors.get(t.id)!, lastTickAt: end })
      .where(sql`${tokens.id} = ${t.id}`);
  }
  for (const t of history.traders) {
    await db.update(traders).set({ cashBalance: t.cash }).where(sql`${traders.id} = ${t.id}`);
    const held = t.holdings;
    if (held.length > 0) {
      await db.insert(positions).values(
        held.map((h) => ({ traderId: t.id, tokenId: h.tokenId, quantity: h.quantity, avgCost: h.avgCost, realizedPnl: h.realizedPnl, updatedAt: end })),
      );
    }
  }

  const tradeIds: number[] = [];
  for (const c of chunks(history.trades, 2000)) {
    const rows = await db
      .insert(trades)
      .values(
        c.map((t) => ({
          traderId: t.traderId,
          tokenId: t.tokenId,
          side: t.side,
          quantity: t.quantity,
          price: t.price,
          notional: t.notional,
          realizedPnl: t.realizedPnl,
          source: "sim" as const,
          createdAt: t.createdAt,
        })),
      )
      .returning({ id: trades.id });
    tradeIds.push(...rows.map((r) => r.id));
  }
  console.log(`Inserted ${history.ticks.length} ticks, ${history.candles.length} candles, ${history.trades.length} trades.`);

  // Demo user: follows, copy settings and a mirrored copy-trade history.
  const traderByHandle = new Map(traderRows.map((t) => [t.handle, t]));
  await db.insert(follows).values(
    FOLLOWED.map((h, i) => ({ userId: user.id, traderId: traderByHandle.get(h)!.id, createdAt: new Date(start.getTime() + i * 3_600_000) })),
  );
  const settingsRows = await db
    .insert(copySettings)
    .values(Object.entries(COPIED).map(([h, s]) => ({ userId: user.id, traderId: traderByHandle.get(h)!.id, ...s })))
    .returning();
  const settingsByTrader = new Map(settingsRows.map((s) => [s.traderId, s]));

  const windowStart = end.getTime() - COPY_WINDOW_HOURS * 3_600_000;
  let cash = user.startingBalance;
  const userPos = new Map<number, PositionState>();
  type UserTradeRow = typeof trades.$inferInsert;
  const userTrades: UserTradeRow[] = [];
  const notes: (typeof notifications.$inferInsert)[] = [];

  // A couple of manual paper trades at the start of the window.
  for (const [symbol, amount] of [
    ["DEMO", 1200],
    ["TEST", 600],
  ] as const) {
    const token = tokenRows.find((t) => t.symbol === symbol)!;
    const price = priceAt(history.ticks, token.id, windowStart);
    const r = executePaperTrade({ side: "buy", cash, position: userPos.get(token.id) ?? emptyPosition(), price, notional: amount });
    cash = r.cash;
    userPos.set(token.id, r.position);
    userTrades.push({ userId: user.id, tokenId: token.id, side: "buy", quantity: r.quantity, price, notional: r.notional, realizedPnl: null, source: "manual", createdAt: new Date(windowStart) });
  }

  history.trades.forEach((t, i) => {
    const at = t.createdAt.getTime();
    if (at < windowStart) return;
    const s = settingsByTrader.get(t.traderId);
    const handle = handleOf.get(t.traderId)!;
    const symbol = symbolOf.get(t.tokenId)!;
    const sourceId = tradeIds[i]!;
    const followed = FOLLOWED.includes(handle);
    if (!s) {
      if (followed && at > end.getTime() - 12 * 3_600_000) {
        notes.push({
          userId: user.id,
          type: "trader_trade",
          traderId: t.traderId,
          tradeId: sourceId,
          title: `@${handle} ${t.side === "buy" ? "bought" : "sold"} $${symbol}`,
          body: `${formatUsd(t.notional)} at ${formatPrice(t.price)}`,
          createdAt: t.createdAt,
        });
      }
      return;
    }
    const pos = userPos.get(t.tokenId) ?? emptyPosition();
    let r: ReturnType<typeof executePaperTrade> | null = null;
    if (t.side === "buy") {
      const d = sizeCopyBuy({ settings: s, traderNotional: t.notional, price: t.price, availableCash: cash });
      if (d.action === "execute") r = executePaperTrade({ side: "buy", cash, position: pos, price: t.price, notional: d.notional });
    } else {
      const d = sizeCopySell({ settings: s, traderQuantityBefore: t.quantityBefore, traderQuantitySold: t.quantity, followerQuantity: pos.quantity });
      if (d.action === "execute") r = executePaperTrade({ side: "sell", cash, position: pos, price: t.price, quantity: d.quantity });
    }
    if (!r) return;
    cash = r.cash;
    userPos.set(t.tokenId, r.position);
    userTrades.push({
      userId: user.id,
      tokenId: t.tokenId,
      side: t.side,
      quantity: r.quantity,
      price: t.price,
      notional: r.notional,
      realizedPnl: r.realizedPnl,
      source: "copy",
      copiedFromTradeId: sourceId,
      copySettingsId: s.id,
      createdAt: t.createdAt,
    });
    notes.push({
      userId: user.id,
      type: "copy_executed",
      traderId: t.traderId,
      title: `Copied @${handle}: ${t.side === "buy" ? "bought" : "sold"} $${symbol}`,
      body: `${formatQty(r.quantity)} ${symbol} for ${formatUsd(r.notional)}${r.realizedPnl !== null ? ` (PnL ${formatUsd(r.realizedPnl, { sign: true })})` : ""}`,
      createdAt: t.createdAt,
    });
  });

  for (const c of chunks(userTrades, 1000)) await db.insert(trades).values(c);
  await db.update(users).set({ cashBalance: cash }).where(sql`${users.id} = ${user.id}`);
  const openUser = [...userPos.entries()];
  if (openUser.length > 0) {
    await db.insert(positions).values(openUser.map(([tokenId, p]) => ({ userId: user.id, tokenId, ...p, updatedAt: end })));
  }
  const readCutoff = end.getTime() - 2 * 3_600_000;
  for (const c of chunks(notes, 1000)) {
    await db.insert(notifications).values(c.map((n) => ({ ...n, readAt: (n.createdAt as Date).getTime() < readCutoff ? end : null })));
  }

  // Social engagement on the last two days of trades.
  const rng = createRng(SEED, "seed-social");
  const likeRows: (typeof likes.$inferInsert)[] = [];
  const commentRows: (typeof comments.$inferInsert)[] = [];
  const socialCutoff = end.getTime() - 48 * 3_600_000;
  history.trades.forEach((t, i) => {
    if (t.createdAt.getTime() < socialCutoff) return;
    const tradeId = tradeIds[i]!;
    const others = traderRows.filter((tr) => tr.id !== t.traderId);
    const weight = Math.min(1, Math.log10(Math.max(10, t.notional)) / 5);
    const likeCount = Math.floor(rng() * 9 * weight);
    const shuffled = [...others].sort(() => rng() - 0.5).slice(0, likeCount);
    for (const tr of shuffled) likeRows.push({ tradeId, traderId: tr.id, createdAt: new Date(t.createdAt.getTime() + 60_000) });
    if (rng() < 0.12) likeRows.push({ tradeId, userId: user.id, createdAt: new Date(t.createdAt.getTime() + 120_000) });
    if (rng() < 0.22) {
      const n = 1 + Math.floor(rng() * 2);
      for (let k = 0; k < n; k++) {
        commentRows.push({
          tradeId,
          traderId: pick(rng, others).id,
          body: pick(rng, COMMENT_SNIPPETS),
          createdAt: new Date(t.createdAt.getTime() + (k + 1) * 90_000),
        });
      }
    }
  });
  for (const c of chunks(likeRows, 5000)) await db.insert(likes).values(c);
  for (const c of chunks(commentRows, 3000)) await db.insert(comments).values(c);

  await db.insert(simState).values({ id: 1, seed: SEED, step: 0 });
  console.log(
    `Seeded ${tokenRows.length} tokens, ${traderRows.length} traders, demo user @${user.handle} with ${userTrades.length} trades, ` +
      `${likeRows.length} likes, ${commentRows.length} comments, ${notes.length} notifications in ${((Date.now() - started) / 1000).toFixed(1)}s.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
