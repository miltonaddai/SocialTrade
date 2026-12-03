import { QTY_EPSILON } from "./pnl";
import type { CopySettingsInput } from "./types";

export const MIN_COPY_NOTIONAL = 1;

export type CopySkipReason =
  | "disabled"
  | "insufficient_balance"
  | "below_minimum"
  | "sells_disabled"
  | "no_position";

export type CopyAdjustment = "capped_max" | "capped_balance";

export type CopyBuyDecision =
  | { action: "execute"; notional: number; quantity: number; adjustments: CopyAdjustment[] }
  | { action: "skip"; reason: CopySkipReason };

export type CopySellDecision =
  | { action: "execute"; quantity: number; fraction: number }
  | { action: "skip"; reason: CopySkipReason };

export interface CopyBuyInput {
  settings: CopySettingsInput;
  traderNotional: number;
  price: number;
  availableCash: number;
  /** When the target exceeds the balance, spend what is left instead of skipping. */
  allowPartial?: boolean;
  minNotional?: number;
}

/** Decide how much cash a follower spends when mirroring a trader's buy. */
export function sizeCopyBuy(input: CopyBuyInput): CopyBuyDecision {
  const { settings, traderNotional, price, availableCash } = input;
  const allowPartial = input.allowPartial ?? true;
  const min = input.minNotional ?? MIN_COPY_NOTIONAL;
  if (!settings.enabled) return { action: "skip", reason: "disabled" };
  if (!(price > 0)) return { action: "skip", reason: "below_minimum" };

  const adjustments: CopyAdjustment[] = [];
  let target = settings.mode === "fixed" ? settings.fixedAmount : (traderNotional * settings.percent) / 100;
  if (!(target > 0)) return { action: "skip", reason: "below_minimum" };

  if (settings.maxPerTrade !== null && settings.maxPerTrade > 0 && target > settings.maxPerTrade) {
    target = settings.maxPerTrade;
    adjustments.push("capped_max");
  }
  if (target > availableCash) {
    if (!allowPartial || availableCash < min) return { action: "skip", reason: "insufficient_balance" };
    target = availableCash;
    adjustments.push("capped_balance");
  }
  if (target < min) return { action: "skip", reason: "below_minimum" };
  return { action: "execute", notional: target, quantity: target / price, adjustments };
}

export interface CopySellInput {
  settings: CopySettingsInput;
  /** Trader's quantity before the sell. */
  traderQuantityBefore: number;
  traderQuantitySold: number;
  followerQuantity: number;
}

/** Mirror a trader's sell by selling the same fraction of the follower's position. */
export function sizeCopySell(input: CopySellInput): CopySellDecision {
  const { settings, traderQuantityBefore, traderQuantitySold, followerQuantity } = input;
  if (!settings.enabled) return { action: "skip", reason: "disabled" };
  if (!settings.copySells) return { action: "skip", reason: "sells_disabled" };
  if (followerQuantity <= QTY_EPSILON) return { action: "skip", reason: "no_position" };
  if (!(traderQuantityBefore > 0) || !(traderQuantitySold > 0)) return { action: "skip", reason: "below_minimum" };
  const fraction = Math.min(1, traderQuantitySold / traderQuantityBefore);
  const quantity = fraction >= 0.999 ? followerQuantity : followerQuantity * fraction;
  return { action: "execute", quantity, fraction };
}

export function describeSkipReason(reason: CopySkipReason): string {
  switch (reason) {
    case "disabled":
      return "Copy trading is paused for this trader";
    case "insufficient_balance":
      return "Not enough paper balance to copy this trade";
    case "below_minimum":
      return "Copy size was below the minimum";
    case "sells_disabled":
      return "Copying sells is turned off";
    case "no_position":
      return "You don't hold this token, so there was nothing to sell";
  }
}

export const DEFAULT_COPY_SETTINGS: CopySettingsInput = {
  enabled: true,
  mode: "fixed",
  fixedAmount: 100,
  percent: 10,
  maxPerTrade: 500,
  copySells: true,
};
