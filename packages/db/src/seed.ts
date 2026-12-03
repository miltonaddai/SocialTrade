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
  type TradeSide,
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
import { getDb, insert, insertMany, run, transaction, type Param } from "./client";
import { databasePath } from "./env";
import { TABLES } from "./schema";

export const SEED = "socialtrade-demo-v1";
const HISTORY_DAYS = 8;
const FOLLOWED = ["MockWhale", "demo_trader_01", "SampleSniper", "demo_trader_03", "DummyAlpha"];
const COPIED: Record<string, CopySettingsInput> = {
  MockWhale: { enabled: true, mode: "fixed", fixedAmount: 250, percent: 10, maxPerTrade: 500, copySells: true },
  demo_trader_01: { enabled: true, mode: "percent", fixedAmount: 100, percent: 5, maxPerTrade: 400, copySells: true },
};
const COPY_WINDOW_HOURS = 36;

function priceAt(ticks: SimTick[], tokenId: number, at: number): number {
  let p = 0;
  for (const t of ticks) {
    if (t.tokenId !== tokenId) continue;
    if (t.ts.getTime() > at) break;
    p = t.price;
  }
  return p;
}

interface UserTradeRow {
  token_id: number;
  side: TradeSide;
  quantity: number;
  price: number;
  notional: number;
  realized_pnl: number | null;
  source: "manual" | "copy";
  copied_from_trade_id: number | null;
  copy_settings_id: number | null;
  created_at: number;
}

interface NoteRow {
  type: "trader_trade" | "copy_executed";
  trader_id: number;
  trade_id: number | null;
  title: string;
  body: string;
  created_at: number;
}

/** Wipe the database and seed tokens, traders, the demo user and simulated history. */
export function seedDatabase(log: (msg: string) => void = console.log): void {
  const started = Date.now();
  const end = Math.floor(Date.now() / 60_000) * 60_000;
  const start = end - HISTORY_DAYS * 86_400_000;
  log(`Seeding ${databasePath()} ...`);
  getDb();

  transaction(() => {
    for (const t of TABLES) run(`delete from ${t}`);

    const tokenRows = TOKEN_SEEDS.map((t, i) => {
      const id = insert("tokens", {
        symbol: t.symbol,
        name: t.name,
        description: t.description,
        contract_address: fakeAddress("MOCK", i + 1),
        color: t.color,
        initial_price: t.initialPrice,
        anchor_price: t.initialPrice,
        volatility: t.volatility,
        last_price: t.initialPrice,
        created_at: start,
      });
      return { ...t, id };
    });
    const traderRows = TRADER_SEEDS.map((t, i) => {
      const id = insert("traders", {
        handle: t.handle,
        display_name: t.displayName,
        bio: t.bio,
        avatar_seed: t.handle,
        wallet: fakeAddress("DEMO", i + 1),
        style: t.style,
        activity: t.activity,
        skill: t.skill,
        risk: t.risk,
        base_followers: t.baseFollowers,
        cash_balance: t.startingBalance,
        starting_balance: t.startingBalance,
        created_at: start,
      });
      return { ...t, id };
    });
    const userId = insert("users", {
      handle: DEMO_USER_SEED.handle,
      display_name: DEMO_USER_SEED.displayName,
      bio: DEMO_USER_SEED.bio,
      avatar_seed: DEMO_USER_SEED.handle,
      cash_balance: DEMO_USER_SEED.startingBalance,
      starting_balance: DEMO_USER_SEED.startingBalance,
      is_demo: true,
      created_at: start,
    });

    log(`Simulating ${HISTORY_DAYS} days of market history ...`);
    const symbolOf = new Map(tokenRows.map((t) => [t.id, t.symbol]));
    const handleOf = new Map(traderRows.map((t) => [t.id, t.handle]));
    const history = simulateHistory({ seed: SEED, start: new Date(start), end: new Date(end), tokens: tokenRows, traders: traderRows });

    insertMany(
      "price_ticks",
      history.ticks.map((t) => ({ token_id: t.tokenId, price: t.price, volume: t.volume, ts: t.ts.getTime() })),
    );
    insertMany(
      "candles",
      history.candles.map((c) => ({
        token_id: c.tokenId,
        interval: c.interval,
        bucket_start: c.bucketStart.getTime(),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      })),
    );
    insertMany(
      "trader_snapshots",
      history.snapshots.map((s) => ({ trader_id: s.traderId, ts: s.ts.getTime(), equity: s.equity, pnl: s.pnl })),
    );
    for (const t of tokenRows) {
      run(`update tokens set last_price = ?, anchor_price = ?, last_tick_at = ? where id = ?`, history.prices.get(t.id)!, history.anchors.get(t.id)!, end, t.id);
    }
    for (const t of history.traders) {
      run(`update traders set cash_balance = ? where id = ?`, t.cash, t.id);
      insertMany(
        "positions",
        t.holdings.map((h) => ({ trader_id: t.id, token_id: h.tokenId, quantity: h.quantity, avg_cost: h.avgCost, realized_pnl: h.realizedPnl, updated_at: end })),
      );
    }

    const tradeIds = insertMany(
      "trades",
      history.trades.map((t) => ({
        trader_id: t.traderId,
        token_id: t.tokenId,
        side: t.side,
        quantity: t.quantity,
        price: t.price,
        notional: t.notional,
        realized_pnl: t.realizedPnl,
        source: "sim",
        created_at: t.createdAt.getTime(),
      })),
    );
    log(`Inserted ${history.ticks.length} ticks, ${history.candles.length} candles, ${history.trades.length} trades.`);

    // Demo user: follows, copy settings and a mirrored copy-trade history.
    const traderByHandle = new Map(traderRows.map((t) => [t.handle, t]));
    insertMany(
      "follows",
      FOLLOWED.map((h, i) => ({ user_id: userId, trader_id: traderByHandle.get(h)!.id, created_at: start + i * 3_600_000 })),
    );
    const settingsByTrader = new Map<number, CopySettingsInput & { id: number }>();
    for (const [h, s] of Object.entries(COPIED)) {
      const traderId = traderByHandle.get(h)!.id;
      const id = insert("copy_settings", {
        user_id: userId,
        trader_id: traderId,
        enabled: s.enabled,
        mode: s.mode,
        fixed_amount: s.fixedAmount,
        percent: s.percent,
        max_per_trade: s.maxPerTrade,
        copy_sells: s.copySells,
        created_at: start,
        updated_at: start,
      });
      settingsByTrader.set(traderId, { ...s, id });
    }

    const windowStart = end - COPY_WINDOW_HOURS * 3_600_000;
    let cash = DEMO_USER_SEED.startingBalance;
    const userPos = new Map<number, PositionState>();
    const userTrades: UserTradeRow[] = [];
    const notes: NoteRow[] = [];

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
      userTrades.push({
        token_id: token.id,
        side: "buy",
        quantity: r.quantity,
        price,
        notional: r.notional,
        realized_pnl: null,
        source: "manual",
        copied_from_trade_id: null,
        copy_settings_id: null,
        created_at: windowStart,
      });
    }

    history.trades.forEach((t, i) => {
      const at = t.createdAt.getTime();
      if (at < windowStart) return;
      const s = settingsByTrader.get(t.traderId);
      const handle = handleOf.get(t.traderId)!;
      const symbol = symbolOf.get(t.tokenId)!;
      const sourceId = tradeIds[i]!;
      const verb = t.side === "buy" ? "bought" : "sold";
      if (!s) {
        if (FOLLOWED.includes(handle) && at > end - 12 * 3_600_000) {
          notes.push({
            type: "trader_trade",
            trader_id: t.traderId,
            trade_id: sourceId,
            title: `@${handle} ${verb} $${symbol}`,
            body: `${formatUsd(t.notional)} at ${formatPrice(t.price)}`,
            created_at: at,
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
        token_id: t.tokenId,
        side: t.side,
        quantity: r.quantity,
        price: t.price,
        notional: r.notional,
        realized_pnl: r.realizedPnl,
        source: "copy",
        copied_from_trade_id: sourceId,
        copy_settings_id: s.id,
        created_at: at,
      });
      notes.push({
        type: "copy_executed",
        trader_id: t.traderId,
        trade_id: null,
        title: `Copied @${handle}: ${verb} $${symbol}`,
        body: `${formatQty(r.quantity)} ${symbol} for ${formatUsd(r.notional)}${r.realizedPnl !== null ? ` (PnL ${formatUsd(r.realizedPnl, { sign: true })})` : ""}`,
        created_at: at,
      });
    });

    insertMany(
      "trades",
      userTrades.map((t) => ({ user_id: userId, ...t }) as Record<string, Param>),
    );
    run(`update users set cash_balance = ? where id = ?`, cash, userId);
    insertMany(
      "positions",
      [...userPos.entries()].map(([tokenId, p]) => ({
        user_id: userId,
        token_id: tokenId,
        quantity: p.quantity,
        avg_cost: p.avgCost,
        realized_pnl: p.realizedPnl,
        updated_at: end,
      })),
    );
    const readCutoff = end - 2 * 3_600_000;
    insertMany(
      "notifications",
      notes.map((n) => ({ user_id: userId, ...n, read_at: n.created_at < readCutoff ? end : null }) as Record<string, Param>),
    );

    // Social engagement on the last two days of trades.
    const rng = createRng(SEED, "seed-social");
    const likeRows: Record<string, Param>[] = [];
    const commentRows: Record<string, Param>[] = [];
    const socialCutoff = end - 48 * 3_600_000;
    history.trades.forEach((t, i) => {
      const at = t.createdAt.getTime();
      if (at < socialCutoff) return;
      const tradeId = tradeIds[i]!;
      const others = traderRows.filter((tr) => tr.id !== t.traderId);
      const weight = Math.min(1, Math.log10(Math.max(10, t.notional)) / 5);
      const likeCount = Math.floor(rng() * 9 * weight);
      const shuffled = [...others].sort(() => rng() - 0.5).slice(0, likeCount);
      for (const tr of shuffled) likeRows.push({ trade_id: tradeId, user_id: null, trader_id: tr.id, created_at: at + 60_000 });
      if (rng() < 0.12) likeRows.push({ trade_id: tradeId, user_id: userId, trader_id: null, created_at: at + 120_000 });
      if (rng() < 0.22) {
        const n = 1 + Math.floor(rng() * 2);
        for (let k = 0; k < n; k++) {
          commentRows.push({ trade_id: tradeId, trader_id: pick(rng, others).id, body: pick(rng, COMMENT_SNIPPETS), created_at: at + (k + 1) * 90_000 });
        }
      }
    });
    insertMany("likes", likeRows);
    insertMany("comments", commentRows);

    run(`insert into sim_state (id, seed, step, updated_at) values (1, ?, 0, ?)`, SEED, end);
    log(
      `Seeded ${tokenRows.length} tokens, ${traderRows.length} traders, demo user @${DEMO_USER_SEED.handle} with ${userTrades.length} trades, ` +
        `${likeRows.length} likes, ${commentRows.length} comments, ${notes.length} notifications in ${((Date.now() - started) / 1000).toFixed(1)}s.`,
    );
  });
  getDb().exec("vacuum");
}
