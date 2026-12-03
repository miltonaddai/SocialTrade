import { randomUUID } from "node:crypto";
import {
  bucketStart,
  QTY_EPSILON,
  type CandleInterval,
  type PriceFeed,
  type PositionState,
  type TradeSide,
  type TraderActivityFeed,
  type TraderState,
  type TraderStyle,
} from "@socialtrade/core";
import {
  applyIntent,
  COMMENT_SNIPPETS,
  createRng,
  pick,
  SimulatedPriceFeed,
  SimulatedTraderActivityFeed,
  stepAnchor,
} from "@socialtrade/mock-data";
import { all, insertMany, one, run, transaction } from "./client";
import { envNumber } from "./env";
import { recordTraderTrade } from "./trading";

export interface EngineOptions {
  tickMs?: number;
  activityBoost?: number;
  priceFeed?: PriceFeed;
  activityFeed?: TraderActivityFeed;
  log?: (msg: string) => void;
}

export interface TickResult {
  step: number;
  prices: number;
  trades: number;
}

const SNAPSHOT_EVERY_MS = 60_000;
const LEASE_MS = 30_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

interface TokenRow {
  id: number;
  symbol: string;
  lastPrice: number;
  anchorPrice: number;
  volatility: number;
  lastTickAt: number | null;
}

interface TraderRow {
  id: number;
  handle: string;
  style: string;
  cash: number;
  activity: number;
  skill: number;
  risk: number;
  startingBalance: number;
}

interface PendingTrade {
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
}

/**
 * Advance the market by one tick. Price and activity feeds (which may be
 * async) run first against a snapshot of the state; every write then happens
 * in one synchronous SQLite transaction.
 */
export async function runTick(opts: EngineOptions = {}): Promise<TickResult> {
  const tickMs = opts.tickMs ?? envNumber("SIM_TICK_MS", 2000);
  const state = one<{ seed: string; step: number }>(`select seed, step from sim_state where id = 1`);
  if (!state) throw new Error("Simulator state missing. Run `npm run db:setup` first.");
  const step = state.step + 1;
  const now = new Date();
  const nowMs = now.getTime();
  const priceFeed = opts.priceFeed ?? new SimulatedPriceFeed(state.seed);
  const activityFeed =
    opts.activityFeed ??
    new SimulatedTraderActivityFeed(state.seed, { activityBoost: opts.activityBoost ?? envNumber("SIM_ACTIVITY_BOOST", 12) });

  const tokenRows = all<TokenRow>(
    `select id, symbol, last_price as lastPrice, anchor_price as anchorPrice, volatility, last_tick_at as lastTickAt from tokens order by id`,
  );
  const lastTick = tokenRows[0]?.lastTickAt ?? nowMs - tickMs;
  const dtSeconds = Math.min(60, Math.max(0.5, (nowMs - lastTick) / 1000));

  // 1. Prices
  const updates = await priceFeed.nextPrices({
    tokens: tokenRows.map((t) => ({ id: t.id, symbol: t.symbol, price: t.lastPrice, anchorPrice: t.anchorPrice, volatility: t.volatility })),
    at: now,
    step,
    dtSeconds,
  });
  const tokenById = new Map(tokenRows.map((t) => [t.id, t]));
  const anchorRng = createRng(state.seed, "anchor", step);
  const prices = new Map<number, number>();
  const tokenWrites: { id: number; price: number; anchor: number }[] = [];
  for (const u of updates) {
    const tok = tokenById.get(u.tokenId);
    if (!tok) continue;
    prices.set(u.tokenId, u.price);
    tokenWrites.push({ id: u.tokenId, price: u.price, anchor: stepAnchor(tok.anchorPrice, anchorRng, dtSeconds) });
  }

  // 2. Trader activity
  const hourAgo = all<{ tokenId: number; close: number }>(
    `select k.id as tokenId,
       (select c.close from candles c where c.token_id = k.id and c.interval = '5m' and c.bucket_start <= ?
        order by c.bucket_start desc limit 1) as close
     from tokens k`,
    nowMs - HOUR,
  );
  const recentReturns = new Map<number, number>();
  for (const r of hourAgo) {
    const p = prices.get(r.tokenId);
    if (p && r.close > 0) recentReturns.set(r.tokenId, p / r.close - 1);
  }

  const traderRows = all<TraderRow>(
    `select id, handle, style, cash_balance as cash, activity, skill, risk, starting_balance as startingBalance from traders order by id`,
  );
  const posRows = all<{ traderId: number; tokenId: number; quantity: number; avgCost: number; realizedPnl: number }>(
    `select trader_id as traderId, token_id as tokenId, quantity, avg_cost as avgCost, realized_pnl as realizedPnl
     from positions where trader_id is not null`,
  );
  const states: TraderState[] = traderRows.map((t) => ({
    id: t.id,
    style: t.style as TraderStyle,
    cash: t.cash,
    activity: t.activity,
    skill: t.skill,
    risk: t.risk,
    holdings: posRows
      .filter((p) => p.traderId === t.id)
      .map((p) => ({ tokenId: p.tokenId, quantity: p.quantity, avgCost: p.avgCost, realizedPnl: p.realizedPnl })),
  }));

  const intents = await activityFeed.nextTrades({ traders: states, prices, recentReturns, at: now, step, dtSeconds });
  const pending: PendingTrade[] = [];
  for (const intent of intents) {
    const trader = states.find((s) => s.id === intent.traderId);
    const row = traderRows.find((t) => t.id === intent.traderId);
    const token = tokenById.get(intent.tokenId);
    const price = prices.get(intent.tokenId);
    if (!trader || !row || !token || !price) continue;
    const exec = applyIntent(trader, intent, price);
    if (!exec) continue;
    const holding = trader.holdings.find((h) => h.tokenId === intent.tokenId)!;
    pending.push({
      traderId: row.id,
      traderHandle: row.handle,
      tokenId: token.id,
      tokenSymbol: token.symbol,
      side: exec.side,
      quantity: exec.quantity,
      price,
      notional: exec.notional,
      realizedPnl: exec.realizedPnl,
      quantityBefore: exec.quantityBefore,
      cashAfter: trader.cash,
      positionAfter: { quantity: holding.quantity, avgCost: holding.avgCost, realizedPnl: holding.realizedPnl },
    });
  }

  return transaction(() => {
    // Guard against another writer having advanced the market since the snapshot was read.
    if (run(`update sim_state set step = ?, updated_at = ? where id = 1 and step = ?`, step, nowMs, state.step).changes === 0) {
      throw new Error("Simulator state changed during tick; retrying");
    }

    for (const w of tokenWrites) {
      run(`update tokens set last_price = ?, anchor_price = ?, last_tick_at = ? where id = ?`, w.price, w.anchor, nowMs, w.id);
    }
    insertMany(
      "price_ticks",
      updates.filter((u) => tokenById.has(u.tokenId)).map((u) => ({ token_id: u.tokenId, price: u.price, volume: u.volume, ts: nowMs })),
    );
    for (const interval of ["5m", "1h"] as CandleInterval[]) {
      const b = bucketStart(now, interval).getTime();
      for (const u of updates) {
        if (!tokenById.has(u.tokenId)) continue;
        run(
          `insert into candles (token_id, interval, bucket_start, open, high, low, close, volume) values (?, ?, ?, ?, ?, ?, ?, ?)
           on conflict (token_id, interval, bucket_start) do update set
             high = max(high, excluded.high), low = min(low, excluded.low), close = excluded.close, volume = volume + excluded.volume`,
          u.tokenId,
          interval,
          b,
          u.price,
          u.price,
          u.price,
          u.price,
          u.volume,
        );
      }
    }

    for (const t of pending) recordTraderTrade({ ...t, createdAt: nowMs });

    // 3. Simulated social activity on recent trades
    const socialRng = createRng(state.seed, "social", step);
    if (socialRng() < 0.35 && traderRows.length > 0) {
      const recent = all<{ id: number; traderId: number }>(
        `select id, trader_id as traderId from trades where trader_id is not null and created_at > ? order by id desc limit 20`,
        nowMs - 30 * 60_000,
      );
      if (recent.length > 0) {
        const target = pick(socialRng, recent);
        const actor = pick(socialRng, traderRows.filter((t) => t.id !== target.traderId));
        if (socialRng() < 0.75) {
          run(`insert or ignore into likes (trade_id, trader_id, created_at) values (?, ?, ?)`, target.id, actor.id, nowMs);
        } else {
          run(
            `insert into comments (trade_id, trader_id, body, created_at) values (?, ?, ?, ?)`,
            target.id,
            actor.id,
            pick(socialRng, COMMENT_SNIPPETS),
            nowMs,
          );
        }
      }
    }

    // 4. Equity snapshots once a minute
    if (Math.floor(nowMs / SNAPSHOT_EVERY_MS) !== Math.floor(lastTick / SNAPSHOT_EVERY_MS)) {
      const ts = Math.floor(nowMs / SNAPSHOT_EVERY_MS) * SNAPSHOT_EVERY_MS;
      const startBy = new Map(traderRows.map((t) => [t.id, t.startingBalance]));
      insertMany(
        "trader_snapshots",
        states.map((s) => {
          const equity =
            s.cash + s.holdings.reduce((a, h) => a + (h.quantity > QTY_EPSILON ? h.quantity * (prices.get(h.tokenId) ?? 0) : 0), 0);
          return { trader_id: s.id, ts, equity, pnl: equity - (startBy.get(s.id) ?? 0) };
        }),
        "or ignore",
      );
    }

    // 5. Housekeeping
    if (step % 900 === 0) {
      run(`delete from price_ticks where ts < ?`, nowMs - 3 * DAY);
      run(`delete from candles where interval = '5m' and bucket_start < ?`, nowMs - 10 * DAY);
    }

    return { step, prices: updates.length, trades: pending.length };
  });
}

export interface SimulatorHandle {
  stop(): Promise<void>;
}

interface SimGlobal {
  __socialtradeSim?: SimulatorHandle;
}

/** Take or renew the single-row lease; true when this process holds it. */
function acquireLease(owner: string): boolean {
  const now = Date.now();
  return (
    run(
      `insert into sim_lease (id, owner, expires_at) values (1, ?, ?)
       on conflict (id) do update set owner = excluded.owner, expires_at = excluded.expires_at
       where sim_lease.owner = excluded.owner or sim_lease.expires_at < ?`,
      owner,
      now + LEASE_MS,
      now,
    ).changes > 0
  );
}

function releaseLease(owner: string): void {
  run(`delete from sim_lease where id = 1 and owner = ?`, owner);
}

/**
 * Start the tick loop. A lease row in the database makes sure only one
 * process (web server or `npm run sim`) drives the market at a time; others
 * stand by and take over if the holder stops renewing it.
 */
export function startSimulator(opts: EngineOptions = {}): SimulatorHandle {
  const g = globalThis as unknown as SimGlobal;
  if (g.__socialtradeSim) return g.__socialtradeSim;
  const log = opts.log ?? ((m: string) => console.log(`[sim] ${m}`));
  const tickMs = opts.tickMs ?? envNumber("SIM_TICK_MS", 2000);
  const owner = `${process.pid}-${randomUUID()}`;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let haveLease = false;
  let failures = 0;

  const schedule = (ms: number) => {
    if (!stopped) timer = setTimeout(loop, ms);
  };

  async function loop() {
    try {
      const had = haveLease;
      haveLease = acquireLease(owner);
      if (!haveLease) {
        if (had || failures === 0) log("another process is running the simulator; standing by");
        failures = 0;
        return schedule(10_000);
      }
      if (!had) log(`running (tick ${tickMs}ms)`);
      const started = Date.now();
      const r = await runTick({ ...opts, tickMs });
      failures = 0;
      if (r.trades > 0) log(`step ${r.step}: ${r.trades} trade(s)`);
      schedule(Math.max(50, tickMs - (Date.now() - started)));
    } catch (err) {
      failures++;
      const msg = err instanceof Error ? err.message : String(err);
      log(`tick failed (${failures}): ${msg}`);
      // Give up the lease on persistent failure so another process can take over.
      if (haveLease && failures >= 5) {
        try {
          releaseLease(owner);
        } catch {
          // Database unavailable; the lease expires on its own.
        }
        haveLease = false;
      }
      schedule(Math.min(30_000, tickMs * 2 ** Math.min(failures, 4)));
    }
  }

  schedule(0);
  const handle: SimulatorHandle = {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (haveLease) {
        try {
          releaseLease(owner);
        } catch {
          // Ignore: the lease expires on its own.
        }
      }
      g.__socialtradeSim = undefined;
    },
  };
  g.__socialtradeSim = handle;
  return handle;
}
