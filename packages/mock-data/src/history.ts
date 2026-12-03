import {
  aggregateCandles,
  emptyPosition,
  executePaperTrade,
  summarizePortfolio,
  type Candle,
  type CandleInterval,
  type HoldingState,
  type TokenMarketState,
  type TradeSide,
  type TraderState,
} from "@socialtrade/core";
import { decideTrades } from "./activity";
import type { TokenSeed, TraderSeed } from "./catalog";
import { stepAnchor, stepPrice } from "./market";
import { createRng } from "./rng";

export interface SimToken extends TokenSeed {
  id: number;
}

export interface SimTrader extends TraderSeed {
  id: number;
}

export interface SimTick {
  tokenId: number;
  ts: Date;
  price: number;
  volume: number;
}

export interface SimCandle extends Candle {
  tokenId: number;
  interval: CandleInterval;
}

export interface SimTrade {
  traderId: number;
  tokenId: number;
  side: TradeSide;
  quantity: number;
  price: number;
  notional: number;
  realizedPnl: number | null;
  createdAt: Date;
  /** Trader's holding before this trade (used to mirror sells proportionally). */
  quantityBefore: number;
}

export interface SimSnapshot {
  traderId: number;
  ts: Date;
  equity: number;
  pnl: number;
}

export interface HistoryOptions {
  seed: string;
  start: Date;
  end: Date;
  tokens: SimToken[];
  traders: SimTrader[];
  /** Resolution of the price walk. */
  priceStepSeconds?: number;
  /** How often traders get a chance to act. */
  tradeStepSeconds?: number;
  /** How often a tick row is kept (candles still use every price step). */
  tickEverySeconds?: number;
  snapshotEverySeconds?: number;
  activityBoost?: number;
}

export interface HistoryResult {
  ticks: SimTick[];
  candles: SimCandle[];
  trades: SimTrade[];
  snapshots: SimSnapshot[];
  traders: TraderState[];
  prices: Map<number, number>;
  anchors: Map<number, number>;
}

/** Run the simulator over a time window entirely in memory. Same inputs always give the same output. */
export function simulateHistory(opts: HistoryOptions): HistoryResult {
  const priceStep = opts.priceStepSeconds ?? 60;
  const tradeStep = opts.tradeStepSeconds ?? 300;
  const tickEvery = opts.tickEverySeconds ?? 300;
  const snapEvery = opts.snapshotEverySeconds ?? 3600;
  const startMs = opts.start.getTime();
  const endMs = opts.end.getTime();

  const market: TokenMarketState[] = opts.tokens.map((t) => ({
    id: t.id,
    symbol: t.symbol,
    price: t.initialPrice,
    anchorPrice: t.initialPrice,
    volatility: t.volatility,
  }));
  const traders: TraderState[] = opts.traders.map((t) => ({
    id: t.id,
    style: t.style,
    cash: t.startingBalance,
    activity: t.activity,
    skill: t.skill,
    risk: t.risk,
    holdings: [],
  }));
  const startingBalance = new Map(opts.traders.map((t) => [t.id, t.startingBalance]));

  const points = new Map<number, { ts: number; price: number; volume: number }[]>(market.map((m) => [m.id, []]));
  const hourAgo = new Map<number, number[]>(market.map((m) => [m.id, []]));
  const ticks: SimTick[] = [];
  const trades: SimTrade[] = [];
  const snapshots: SimSnapshot[] = [];
  const lookback = Math.max(1, Math.round(3600 / priceStep));

  let step = 0;
  for (let ts = startMs; ts <= endMs; ts += priceStep * 1000, step++) {
    const rng = createRng(opts.seed, "history-price", step);
    for (const m of market) {
      if (step > 0) {
        const next = stepPrice(m, rng, priceStep);
        m.price = next.price;
        m.anchorPrice = stepAnchor(m.anchorPrice, rng, priceStep);
        points.get(m.id)!.push({ ts, price: m.price, volume: next.volume });
      } else {
        points.get(m.id)!.push({ ts, price: m.price, volume: 0 });
      }
      const buf = hourAgo.get(m.id)!;
      buf.push(m.price);
      if (buf.length > lookback + 1) buf.shift();
      if ((ts - startMs) % (tickEvery * 1000) === 0) {
        ticks.push({ tokenId: m.id, ts: new Date(ts), price: m.price, volume: points.get(m.id)!.at(-1)!.volume });
      }
    }

    const elapsed = (ts - startMs) / 1000;
    const prices = new Map(market.map((m) => [m.id, m.price]));

    if (step > 0 && elapsed % tradeStep === 0) {
      const recentReturns = new Map(
        market.map((m) => {
          const buf = hourAgo.get(m.id)!;
          return [m.id, buf.length > 0 ? m.price / buf[0]! - 1 : 0];
        }),
      );
      const intents = decideTrades(
        {
          traders,
          prices,
          recentReturns,
          tokenIds: market.map((m) => m.id),
          dtSeconds: tradeStep,
          activityBoost: opts.activityBoost,
        },
        createRng(opts.seed, "history-activity", step),
      );
      // Spread trades across the step so timestamps look organic.
      const jitterRng = createRng(opts.seed, "history-jitter", step);
      for (const intent of intents) {
        const trader = traders.find((t) => t.id === intent.traderId)!;
        const price = prices.get(intent.tokenId)!;
        const trade = applyIntent(trader, intent, price);
        if (trade) {
          const createdAt = new Date(ts - Math.floor(jitterRng() * tradeStep * 1000));
          trades.push({ ...trade, createdAt });
        }
      }
    }

    if (elapsed % snapEvery === 0) {
      for (const t of traders) {
        const s = summarizePortfolio(t.cash, startingBalance.get(t.id)!, t.holdings, prices);
        snapshots.push({ traderId: t.id, ts: new Date(ts), equity: s.equity, pnl: s.totalPnl });
      }
    }
  }

  const candles: SimCandle[] = [];
  for (const [tokenId, pts] of points) {
    for (const interval of ["5m", "1h"] as const) {
      for (const c of aggregateCandles(pts, interval)) candles.push({ ...c, tokenId, interval });
    }
  }
  trades.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  return {
    ticks,
    candles,
    trades,
    snapshots,
    traders,
    prices: new Map(market.map((m) => [m.id, m.price])),
    anchors: new Map(market.map((m) => [m.id, m.anchorPrice])),
  };
}

/** Apply a trade intent to an in-memory trader. Returns the executed trade or null if it could not fill. */
export function applyIntent(
  trader: TraderState,
  intent: { tokenId: number; side: TradeSide; notional?: number; sellFraction?: number },
  price: number,
): Omit<SimTrade, "createdAt"> | null {
  let holding = trader.holdings.find((h) => h.tokenId === intent.tokenId);
  const before = holding?.quantity ?? 0;
  try {
    const result =
      intent.side === "buy"
        ? executePaperTrade({
            side: "buy",
            cash: trader.cash,
            position: holding ?? emptyPosition(),
            price,
            notional: Math.min(intent.notional ?? 0, trader.cash),
          })
        : executePaperTrade({
            side: "sell",
            cash: trader.cash,
            position: holding ?? emptyPosition(),
            price,
            quantity: before * Math.min(1, intent.sellFraction ?? 1),
          });
    trader.cash = result.cash;
    if (!holding) {
      holding = { tokenId: intent.tokenId, ...result.position } as HoldingState;
      trader.holdings.push(holding);
    } else {
      Object.assign(holding, result.position);
    }
    return {
      traderId: trader.id,
      tokenId: intent.tokenId,
      side: intent.side,
      quantity: result.quantity,
      price,
      notional: result.notional,
      realizedPnl: result.realizedPnl,
      quantityBefore: before,
    };
  } catch {
    return null;
  }
}
