import type { PriceFeed, PriceUpdate, TokenMarketState } from "@socialtrade/core";
import { createRng, normal, type Rng } from "./rng";

/** Strength of the pull of log-price back toward the anchor, per minute. */
const MEAN_REVERSION_PER_MIN = 0.0009;
/** Chance per minute of a sudden pump or dump. */
const JUMP_PROB_PER_MIN = 0.0012;

/**
 * One step of a mean-reverting geometric random walk with rare jumps.
 * Volatility scales with sqrt(time) so the same parameters work for
 * minute-long history steps and two-second live ticks.
 */
export function stepPrice(token: TokenMarketState, rng: Rng, dtSeconds: number): { price: number; volume: number } {
  const dtMin = dtSeconds / 60;
  const logGap = Math.log(token.anchorPrice / token.price);
  let logReturn = MEAN_REVERSION_PER_MIN * dtMin * logGap + token.volatility * Math.sqrt(dtMin) * normal(rng);
  if (rng() < JUMP_PROB_PER_MIN * dtMin) {
    const size = 0.03 + rng() * 0.09;
    logReturn += rng() < 0.55 ? size : -size;
  }
  logReturn = Math.max(-0.35, Math.min(0.35, logReturn));
  const price = token.price * Math.exp(logReturn);
  const volume = Math.abs(normal(rng)) * 1000 * dtMin * (1 + Math.abs(logReturn) * 200);
  return { price, volume };
}

/** Slowly drift the anchor so prices trend over days instead of staying flat. */
export function stepAnchor(anchor: number, rng: Rng, dtSeconds: number): number {
  const dtMin = dtSeconds / 60;
  return anchor * Math.exp(0.0006 * Math.sqrt(dtMin) * normal(rng));
}

/** Price feed backed by the local simulator. Deterministic for a given seed and step. */
export class SimulatedPriceFeed implements PriceFeed {
  readonly name = "simulated";
  constructor(private readonly seed: string) {}

  async nextPrices(input: { tokens: TokenMarketState[]; step: number; dtSeconds: number }): Promise<PriceUpdate[]> {
    return input.tokens.map((t) => {
      const rng = createRng(this.seed, "price", input.step, t.id);
      const next = stepPrice(t, rng, input.dtSeconds);
      return { tokenId: t.id, price: next.price, volume: next.volume };
    });
  }
}
