import { describe, expect, it } from "vitest";
import { DEFAULT_COPY_SETTINGS, describeSkipReason, sizeCopyBuy, sizeCopySell } from "../copy";
import type { CopySettingsInput } from "../types";

const fixed: CopySettingsInput = { ...DEFAULT_COPY_SETTINGS, mode: "fixed", fixedAmount: 100, maxPerTrade: null };
const pct: CopySettingsInput = { ...DEFAULT_COPY_SETTINGS, mode: "percent", percent: 10, maxPerTrade: null };

describe("sizeCopyBuy", () => {
  it("uses the fixed amount regardless of trader size", () => {
    const d = sizeCopyBuy({ settings: fixed, traderNotional: 50_000, price: 2, availableCash: 1000 });
    expect(d).toEqual({ action: "execute", notional: 100, quantity: 50, adjustments: [] });
  });

  it("uses a percentage of the trader's notional", () => {
    const d = sizeCopyBuy({ settings: pct, traderNotional: 2500, price: 0.5, availableCash: 1000 });
    expect(d.action).toBe("execute");
    if (d.action === "execute") {
      expect(d.notional).toBe(250);
      expect(d.quantity).toBe(500);
    }
  });

  it("caps at max per trade", () => {
    const d = sizeCopyBuy({ settings: { ...pct, maxPerTrade: 150 }, traderNotional: 5000, price: 1, availableCash: 1000 });
    expect(d).toMatchObject({ action: "execute", notional: 150, adjustments: ["capped_max"] });
  });

  it("spends the remaining balance when partial fills are allowed", () => {
    const d = sizeCopyBuy({ settings: fixed, traderNotional: 1, price: 1, availableCash: 60 });
    expect(d).toMatchObject({ action: "execute", notional: 60, adjustments: ["capped_balance"] });
  });

  it("skips on insufficient balance when partial fills are off or the balance is dust", () => {
    expect(sizeCopyBuy({ settings: fixed, traderNotional: 1, price: 1, availableCash: 60, allowPartial: false })).toEqual({
      action: "skip",
      reason: "insufficient_balance",
    });
    expect(sizeCopyBuy({ settings: fixed, traderNotional: 1, price: 1, availableCash: 0.2 })).toEqual({
      action: "skip",
      reason: "insufficient_balance",
    });
  });

  it("skips tiny percentage copies and disabled settings", () => {
    expect(sizeCopyBuy({ settings: pct, traderNotional: 5, price: 1, availableCash: 100 })).toEqual({
      action: "skip",
      reason: "below_minimum",
    });
    expect(sizeCopyBuy({ settings: { ...fixed, enabled: false }, traderNotional: 5, price: 1, availableCash: 100 })).toEqual({
      action: "skip",
      reason: "disabled",
    });
  });
});

describe("sizeCopySell", () => {
  it("sells the same fraction the trader sold", () => {
    const d = sizeCopySell({ settings: fixed, traderQuantityBefore: 1000, traderQuantitySold: 250, followerQuantity: 40 });
    expect(d).toEqual({ action: "execute", quantity: 10, fraction: 0.25 });
  });

  it("closes the whole follower position when the trader exits", () => {
    const d = sizeCopySell({ settings: fixed, traderQuantityBefore: 10, traderQuantitySold: 10, followerQuantity: 7.3 });
    expect(d).toMatchObject({ action: "execute", quantity: 7.3 });
  });

  it("skips when sells are off or nothing is held", () => {
    expect(
      sizeCopySell({ settings: { ...fixed, copySells: false }, traderQuantityBefore: 1, traderQuantitySold: 1, followerQuantity: 1 }),
    ).toEqual({ action: "skip", reason: "sells_disabled" });
    expect(sizeCopySell({ settings: fixed, traderQuantityBefore: 1, traderQuantitySold: 1, followerQuantity: 0 })).toEqual({
      action: "skip",
      reason: "no_position",
    });
  });

  it("has a human description for every skip reason", () => {
    for (const r of ["disabled", "insufficient_balance", "below_minimum", "sells_disabled", "no_position"] as const) {
      expect(describeSkipReason(r).length).toBeGreaterThan(5);
    }
  });
});
