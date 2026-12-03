import type { TradeIntent, TraderActivityFeed, TraderState } from "@socialtrade/core";
import { QTY_EPSILON } from "@socialtrade/core";
import { between, createRng, pick, weightedPick, type Rng } from "./rng";

export const MIN_TRADE_NOTIONAL = 15;

export interface DecideInput {
  traders: TraderState[];
  prices: ReadonlyMap<number, number>;
  recentReturns: ReadonlyMap<number, number>;
  tokenIds: number[];
  dtSeconds: number;
  /** Multiplier on trade frequency (used to keep the live feed busy). */
  activityBoost?: number;
}

function wantsSignal(style: TraderState["style"], ret: number): number {
  switch (style) {
    case "momentum":
    case "scalper":
      return Math.max(0.02, 1 + ret * 40);
    case "contrarian":
      return Math.max(0.02, 1 - ret * 40);
    case "whale":
    case "hodler":
      return Math.max(0.02, 1 - Math.abs(ret) * 10);
    default:
      return 1;
  }
}

function sellProbability(t: TraderState): number {
  switch (t.style) {
    case "hodler":
      return 0.22;
    case "scalper":
      return 0.55;
    case "whale":
      return 0.35;
    default:
      return 0.45;
  }
}

/** Decide one trader's action this step, or null. */
export function decideForTrader(t: TraderState, input: DecideInput, rng: Rng): TradeIntent | null {
  const boost = input.activityBoost ?? 1;
  const p = t.activity * boost * (input.dtSeconds / 3600);
  if (rng() >= p) return null;

  const held = t.holdings.filter((h) => h.quantity > QTY_EPSILON && (input.prices.get(h.tokenId) ?? 0) > 0);
  const canBuy = t.cash >= MIN_TRADE_NOTIONAL * 2;
  const sell = held.length > 0 && (!canBuy || rng() < sellProbability(t));

  if (sell) {
    // Skilled traders tend to take profit on winners and cut deep losers.
    const holding = weightedPick(rng, held, (h) => {
      const price = input.prices.get(h.tokenId) ?? h.avgCost;
      const gain = h.avgCost > 0 ? price / h.avgCost - 1 : 0;
      const signal = gain > 0.01 ? 1 + gain * 30 : gain < -0.12 ? 1.5 : 0.4;
      return rng() < t.skill ? signal : 1;
    });
    const fraction = pick(rng, [0.25, 0.5, 0.5, 1, 1]);
    return { traderId: t.id, tokenId: holding.tokenId, side: "sell", sellFraction: fraction };
  }

  if (!canBuy || input.tokenIds.length === 0) return null;
  const tokenId = weightedPick(rng, input.tokenIds, (id) =>
    rng() < t.skill ? wantsSignal(t.style, input.recentReturns.get(id) ?? 0) : 1,
  );
  const notional = Math.max(MIN_TRADE_NOTIONAL, t.cash * t.risk * between(rng, 0.4, 1.3));
  if (notional > t.cash) return null;
  return { traderId: t.id, tokenId, side: "buy", notional: Math.round(notional * 100) / 100 };
}

export function decideTrades(input: DecideInput, rng: Rng): TradeIntent[] {
  const out: TradeIntent[] = [];
  for (const t of input.traders) {
    const intent = decideForTrader(t, input, rng);
    if (intent) out.push(intent);
  }
  return out;
}

/** Trader activity feed backed by the local simulator. */
export class SimulatedTraderActivityFeed implements TraderActivityFeed {
  readonly name = "simulated";
  constructor(
    private readonly seed: string,
    private readonly options: { activityBoost?: number } = {},
  ) {}

  async nextTrades(input: Parameters<TraderActivityFeed["nextTrades"]>[0]): Promise<TradeIntent[]> {
    const rng = createRng(this.seed, "activity", input.step);
    return decideTrades(
      {
        traders: input.traders,
        prices: input.prices,
        recentReturns: input.recentReturns,
        tokenIds: [...input.prices.keys()],
        dtSeconds: input.dtSeconds,
        activityBoost: this.options.activityBoost,
      },
      rng,
    );
  }
}
