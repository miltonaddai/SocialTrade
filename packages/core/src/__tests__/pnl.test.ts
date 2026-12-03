import { describe, expect, it } from "vitest";
import {
  applyBuy,
  applySell,
  emptyPosition,
  executePaperTrade,
  summarizePortfolio,
  TradeError,
  unrealizedPnl,
  unrealizedPnlPct,
  winRate,
} from "../pnl";

describe("average cost basis", () => {
  it("averages multiple buys", () => {
    let p = applyBuy(emptyPosition(), 10, 2);
    p = applyBuy(p, 30, 4);
    expect(p.quantity).toBe(40);
    expect(p.avgCost).toBeCloseTo(3.5);
    expect(p.realizedPnl).toBe(0);
  });

  it("keeps the basis on partial sells and realizes PnL against it", () => {
    let p = applyBuy(emptyPosition(), 100, 1);
    p = applyBuy(p, 100, 3); // avg 2
    const r = applySell(p, 50, 5);
    expect(r.realizedPnl).toBeCloseTo(150);
    expect(r.position.quantity).toBe(150);
    expect(r.position.avgCost).toBeCloseTo(2);
    expect(r.position.realizedPnl).toBeCloseTo(150);

    const r2 = applySell(r.position, 50, 1);
    expect(r2.realizedPnl).toBeCloseTo(-50);
    expect(r2.position.realizedPnl).toBeCloseTo(100);
  });

  it("resets the basis when the position is closed", () => {
    const p = applyBuy(emptyPosition(), 10, 2);
    const r = applySell(p, 10, 3);
    expect(r.position.quantity).toBe(0);
    expect(r.position.avgCost).toBe(0);
    expect(r.position.realizedPnl).toBeCloseTo(10);
    const reopened = applyBuy(r.position, 5, 10);
    expect(reopened.avgCost).toBe(10);
    expect(reopened.realizedPnl).toBeCloseTo(10);
  });

  it("rejects overselling and bad inputs", () => {
    const p = applyBuy(emptyPosition(), 1, 1);
    expect(() => applySell(p, 2, 1)).toThrow(TradeError);
    expect(() => applyBuy(p, 0, 1)).toThrow(TradeError);
    expect(() => applyBuy(p, 1, -1)).toThrow(TradeError);
  });

  it("tolerates floating point dust when selling everything", () => {
    let p = applyBuy(emptyPosition(), 0.1, 3);
    p = applyBuy(p, 0.2, 3);
    const r = applySell(p, 0.30000000000000004, 3);
    expect(r.position.quantity).toBe(0);
  });
});

describe("unrealized PnL", () => {
  it("marks open positions to market", () => {
    const p = applyBuy(emptyPosition(), 10, 2);
    expect(unrealizedPnl(p, 3)).toBeCloseTo(10);
    expect(unrealizedPnlPct(p, 3)).toBeCloseTo(50);
    expect(unrealizedPnl(emptyPosition(), 3)).toBe(0);
  });
});

describe("executePaperTrade", () => {
  it("buys by notional and debits cash", () => {
    const r = executePaperTrade({ side: "buy", cash: 1000, position: emptyPosition(), price: 4, notional: 200 });
    expect(r.cash).toBe(800);
    expect(r.quantity).toBe(50);
    expect(r.position.avgCost).toBe(4);
    expect(r.realizedPnl).toBeNull();
  });

  it("refuses buys beyond the balance", () => {
    expect(() =>
      executePaperTrade({ side: "buy", cash: 100, position: emptyPosition(), price: 1, notional: 150 }),
    ).toThrowError(/Not enough/);
  });

  it("sells by quantity and credits cash with realized PnL", () => {
    const pos = applyBuy(emptyPosition(), 50, 4);
    const r = executePaperTrade({ side: "sell", cash: 800, position: pos, price: 6, quantity: 20 });
    expect(r.cash).toBe(920);
    expect(r.realizedPnl).toBeCloseTo(40);
    expect(r.position.quantity).toBe(30);
  });
});

describe("summarizePortfolio", () => {
  it("combines cash, positions, realized and unrealized PnL", () => {
    const s = summarizePortfolio(
      500,
      1000,
      [
        { tokenId: 1, quantity: 100, avgCost: 2, realizedPnl: 25 },
        { tokenId: 2, quantity: 0, avgCost: 0, realizedPnl: -10 },
      ],
      new Map([
        [1, 3],
        [2, 9],
      ]),
    );
    expect(s.marketValue).toBe(300);
    expect(s.equity).toBe(800);
    expect(s.unrealizedPnl).toBe(100);
    expect(s.realizedPnl).toBe(15);
    expect(s.totalPnl).toBe(-200);
    expect(s.totalPnlPct).toBe(-20);
  });
});

describe("winRate", () => {
  it("ignores buys and returns null with no closed trades", () => {
    expect(winRate([null, null])).toBeNull();
    expect(winRate([10, -5, null, 3, 0])).toBe(50);
  });
});
