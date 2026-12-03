import { describe, expect, it } from "vitest";
import { fakeAddress, InMemoryDataSource, simulateHistory, TOKEN_SEEDS, TRADER_SEEDS, type HistoryOptions } from "../index";
import { createRng, hashSeed } from "../rng";
import { SimulatedPriceFeed } from "../market";

const tokens = TOKEN_SEEDS.map((t, i) => ({ ...t, id: i + 1 }));
const traders = TRADER_SEEDS.map((t, i) => ({ ...t, id: i + 1 }));
const opts: HistoryOptions = {
  seed: "test-seed",
  start: new Date("2026-01-01T00:00:00Z"),
  end: new Date("2026-01-02T00:00:00Z"),
  tokens,
  traders,
};

describe("rng", () => {
  it("is deterministic per seed", () => {
    const a = createRng("x", 1);
    const b = createRng("x", 1);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(hashSeed("x")).not.toBe(hashSeed("y"));
  });
});

describe("fake catalog", () => {
  it("uses obviously fake 42-char addresses", () => {
    expect(fakeAddress("DEMO", 1)).toBe("0xDEMO000000000000000000000000000000000001");
    expect(fakeAddress("DEMO", 1)).toHaveLength(42);
  });

  it("has unique handles and symbols", () => {
    expect(new Set(TRADER_SEEDS.map((t) => t.handle)).size).toBe(TRADER_SEEDS.length);
    expect(new Set(TOKEN_SEEDS.map((t) => t.symbol)).size).toBe(TOKEN_SEEDS.length);
  });
});

describe("simulateHistory", () => {
  const a = simulateHistory(opts);
  const b = simulateHistory(opts);

  it("is reproducible from the seed", () => {
    expect(a.trades.length).toBe(b.trades.length);
    expect(a.trades.slice(0, 20)).toEqual(b.trades.slice(0, 20));
    expect([...a.prices]).toEqual([...b.prices]);
  });

  it("produces trades, candles and snapshots", () => {
    expect(a.trades.length).toBeGreaterThan(50);
    expect(a.candles.filter((c) => c.interval === "1h" && c.tokenId === 1)).toHaveLength(25);
    expect(a.snapshots.length).toBe(25 * traders.length);
    for (const c of a.candles) {
      expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close));
      expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close));
    }
  });

  it("never lets traders go negative", () => {
    for (const t of a.traders) {
      expect(t.cash).toBeGreaterThanOrEqual(0);
      for (const h of t.holdings) expect(h.quantity).toBeGreaterThanOrEqual(0);
    }
    for (const tr of a.trades) {
      expect(tr.notional).toBeGreaterThan(0);
      if (tr.side === "sell") expect(tr.realizedPnl).not.toBeNull();
    }
  });

  it("keeps prices positive and bounded", () => {
    for (const [id, p] of a.prices) {
      const initial = tokens.find((t) => t.id === id)!.initialPrice;
      expect(p).toBeGreaterThan(initial / 5);
      expect(p).toBeLessThan(initial * 5);
    }
  });

  it("backs an in-memory data source", async () => {
    const ds = new InMemoryDataSource(tokens, traders, a);
    expect((await ds.listTokens())[0]?.symbol).toBe("DEMO");
    const recent = await ds.getRecentTrades({ limit: 5 });
    expect(recent).toHaveLength(5);
    expect(recent[0]!.createdAt.getTime()).toBeGreaterThanOrEqual(recent[4]!.createdAt.getTime());
    expect(await ds.getCandles("DEMO", "1h", 3)).toHaveLength(3);
  });
});

describe("SimulatedPriceFeed", () => {
  it("returns the same prices for the same step", async () => {
    const feed = new SimulatedPriceFeed("s");
    const market = [{ id: 1, symbol: "DEMO", price: 1, anchorPrice: 1, volatility: 0.002 }];
    const x = await feed.nextPrices({ tokens: market, step: 7, dtSeconds: 2 });
    const y = await feed.nextPrices({ tokens: market, step: 7, dtSeconds: 2 });
    expect(x).toEqual(y);
    expect(x[0]!.price).toBeGreaterThan(0);
  });
});
