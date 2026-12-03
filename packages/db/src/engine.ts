import {
  bucketStart,
  QTY_EPSILON,
  type CandleInterval,
  type PriceFeed,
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
import { eq, sql } from "drizzle-orm";
import { getDb, getSql, type Db } from "./client";
import { envNumber } from "./env";
import { candles, comments, likes, positions, priceTicks, simState, tokens, traderSnapshots, traders } from "./schema";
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

const ADVISORY_LOCK_KEY = 74_201_337;
const SNAPSHOT_EVERY_MS = 60_000;

/** Advance the market by one tick inside a single transaction. */
export async function runTick(db: Db, opts: EngineOptions = {}): Promise<TickResult> {
  const tickMs = opts.tickMs ?? envNumber("SIM_TICK_MS", 2000);
  return db.transaction(async (tx) => {
    const [state] = await tx.select().from(simState).where(eq(simState.id, 1)).for("update");
    if (!state) throw new Error("Simulator state missing. Run `npm run db:setup` first.");
    const step = state.step + 1;
    const now = new Date();
    const priceFeed = opts.priceFeed ?? new SimulatedPriceFeed(state.seed);
    const activityFeed =
      opts.activityFeed ??
      new SimulatedTraderActivityFeed(state.seed, { activityBoost: opts.activityBoost ?? envNumber("SIM_ACTIVITY_BOOST", 12) });

    const tokenRows = await tx.select().from(tokens).orderBy(tokens.id);
    const lastTick = tokenRows[0]?.lastTickAt?.getTime() ?? now.getTime() - tickMs;
    const dtSeconds = Math.min(60, Math.max(0.5, (now.getTime() - lastTick) / 1000));

    // 1. Prices
    const updates = await priceFeed.nextPrices({
      tokens: tokenRows.map((t) => ({ id: t.id, symbol: t.symbol, price: t.lastPrice, anchorPrice: t.anchorPrice, volatility: t.volatility })),
      at: now,
      step,
      dtSeconds,
    });
    const anchorRng = createRng(state.seed, "anchor", step);
    const prices = new Map<number, number>();
    for (const u of updates) {
      const tok = tokenRows.find((t) => t.id === u.tokenId);
      if (!tok) continue;
      prices.set(u.tokenId, u.price);
      await tx
        .update(tokens)
        .set({ lastPrice: u.price, anchorPrice: stepAnchor(tok.anchorPrice, anchorRng, dtSeconds), lastTickAt: now })
        .where(eq(tokens.id, u.tokenId));
    }
    if (updates.length > 0) {
      await tx.insert(priceTicks).values(updates.map((u) => ({ tokenId: u.tokenId, price: u.price, volume: u.volume, ts: now })));
      for (const interval of ["5m", "1h"] as CandleInterval[]) {
        const b = bucketStart(now, interval);
        await tx
          .insert(candles)
          .values(updates.map((u) => ({ tokenId: u.tokenId, interval, bucketStart: b, open: u.price, high: u.price, low: u.price, close: u.price, volume: u.volume })))
          .onConflictDoUpdate({
            target: [candles.tokenId, candles.interval, candles.bucketStart],
            set: {
              high: sql`greatest(${candles.high}, excluded.high)`,
              low: sql`least(${candles.low}, excluded.low)`,
              close: sql`excluded.close`,
              volume: sql`${candles.volume} + excluded.volume`,
            },
          });
      }
    }

    // 2. Trader activity
    const hourAgo = await tx.execute<{ token_id: number; close: number }>(sql`
      select distinct on (token_id) token_id, close from candles
      where interval = '5m' and bucket_start <= now() - interval '1 hour'
      order by token_id, bucket_start desc`);
    const recentReturns = new Map<number, number>();
    for (const r of hourAgo) {
      const p = prices.get(r.token_id);
      if (p && r.close > 0) recentReturns.set(r.token_id, p / r.close - 1);
    }

    const traderRows = await tx.select().from(traders).orderBy(traders.id);
    const posRows = await tx.select().from(positions).where(sql`${positions.traderId} is not null`);
    const states: TraderState[] = traderRows.map((t) => ({
      id: t.id,
      style: t.style as TraderStyle,
      cash: t.cashBalance,
      activity: t.activity,
      skill: t.skill,
      risk: t.risk,
      holdings: posRows
        .filter((p) => p.traderId === t.id)
        .map((p) => ({ tokenId: p.tokenId, quantity: p.quantity, avgCost: p.avgCost, realizedPnl: p.realizedPnl })),
    }));

    const intents = await activityFeed.nextTrades({ traders: states, prices, recentReturns, at: now, step, dtSeconds });
    let tradeCount = 0;
    for (const intent of intents) {
      const trader = states.find((s) => s.id === intent.traderId);
      const row = traderRows.find((t) => t.id === intent.traderId);
      const token = tokenRows.find((t) => t.id === intent.tokenId);
      const price = prices.get(intent.tokenId);
      if (!trader || !row || !token || !price) continue;
      const exec = applyIntent(trader, intent, price);
      if (!exec) continue;
      const holding = trader.holdings.find((h) => h.tokenId === intent.tokenId)!;
      await recordTraderTrade(tx, {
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
      tradeCount++;
    }

    // 3. Simulated social activity on recent trades
    const socialRng = createRng(state.seed, "social", step);
    if (socialRng() < 0.35 && traderRows.length > 0) {
      const recent = await tx.execute<{ id: number; trader_id: number }>(sql`
        select id, trader_id from trades where trader_id is not null and created_at > now() - interval '30 minutes'
        order by id desc limit 20`);
      if (recent.length > 0) {
        const target = pick(socialRng, [...recent]);
        const actor = pick(socialRng, traderRows.filter((t) => t.id !== target.trader_id));
        if (socialRng() < 0.75) {
          await tx.insert(likes).values({ tradeId: target.id, traderId: actor.id }).onConflictDoNothing();
        } else {
          await tx.insert(comments).values({ tradeId: target.id, traderId: actor.id, body: pick(socialRng, COMMENT_SNIPPETS) });
        }
      }
    }

    // 4. Equity snapshots once a minute
    if (Math.floor(now.getTime() / SNAPSHOT_EVERY_MS) !== Math.floor(lastTick / SNAPSHOT_EVERY_MS)) {
      const ts = new Date(Math.floor(now.getTime() / SNAPSHOT_EVERY_MS) * SNAPSHOT_EVERY_MS);
      const startBy = new Map(traderRows.map((t) => [t.id, t.startingBalance]));
      await tx
        .insert(traderSnapshots)
        .values(
          states.map((s) => {
            const equity =
              s.cash + s.holdings.reduce((a, h) => a + (h.quantity > QTY_EPSILON ? h.quantity * (prices.get(h.tokenId) ?? 0) : 0), 0);
            return { traderId: s.id, ts, equity, pnl: equity - (startBy.get(s.id) ?? 0) };
          }),
        )
        .onConflictDoNothing();
    }

    // 5. Housekeeping
    if (step % 900 === 0) {
      await tx.execute(sql`delete from price_ticks where ts < now() - interval '3 days'`);
      await tx.execute(sql`delete from candles where interval = '5m' and bucket_start < now() - interval '10 days'`);
    }

    await tx.update(simState).set({ step, updatedAt: now }).where(eq(simState.id, 1));
    return { step, prices: updates.length, trades: tradeCount };
  });
}

export interface SimulatorHandle {
  stop(): Promise<void>;
}

interface SimGlobal {
  __socialtradeSim?: SimulatorHandle;
}

/**
 * Start the tick loop. A Postgres advisory lock makes sure only one process
 * (web server or `npm run sim`) drives the market at a time; others wait.
 */
export function startSimulator(opts: EngineOptions = {}): SimulatorHandle {
  const g = globalThis as unknown as SimGlobal;
  if (g.__socialtradeSim) return g.__socialtradeSim;
  const log = opts.log ?? ((m: string) => console.log(`[sim] ${m}`));
  const tickMs = opts.tickMs ?? envNumber("SIM_TICK_MS", 2000);
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reserved: Awaited<ReturnType<ReturnType<typeof getSql>["reserve"]>> | undefined;
  let haveLock = false;
  let failures = 0;

  const schedule = (ms: number) => {
    if (!stopped) timer = setTimeout(loop, ms);
  };

  async function loop() {
    try {
      if (!haveLock) {
        reserved ??= await getSql().reserve();
        const [row] = await reserved<{ locked: boolean }[]>`select pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) as locked`;
        haveLock = Boolean(row?.locked);
        if (!haveLock) {
          log("another process is running the simulator; standing by");
          return schedule(10_000);
        }
        log(`running (tick ${tickMs}ms)`);
      }
      const started = Date.now();
      const r = await runTick(getDb(), { ...opts, tickMs });
      failures = 0;
      if (r.trades > 0) log(`step ${r.step}: ${r.trades} trade(s)`);
      schedule(Math.max(50, tickMs - (Date.now() - started)));
    } catch (err) {
      failures++;
      const msg = err instanceof Error ? err.message : String(err);
      log(`tick failed (${failures}): ${msg}`);
      if (haveLock && reserved) {
        // Drop the lock on persistent failure so another process can take over.
        if (failures >= 5) {
          await reserved`select pg_advisory_unlock(${ADVISORY_LOCK_KEY})`.catch(() => {});
          haveLock = false;
        }
      }
      schedule(Math.min(30_000, tickMs * 2 ** Math.min(failures, 4)));
    }
  }

  schedule(0);
  const handle: SimulatorHandle = {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (reserved) {
        if (haveLock) await reserved`select pg_advisory_unlock(${ADVISORY_LOCK_KEY})`.catch(() => {});
        reserved.release();
      }
      g.__socialtradeSim = undefined;
    },
  };
  g.__socialtradeSim = handle;
  return handle;
}
