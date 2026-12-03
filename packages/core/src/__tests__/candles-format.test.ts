import { describe, expect, it } from "vitest";
import { aggregateCandles, bucketStart } from "../candles";
import { formatPct, formatPrice, formatUsd, timeAgo } from "../format";

describe("candles", () => {
  it("buckets timestamps", () => {
    expect(bucketStart(new Date("2026-01-01T10:07:31Z"), "5m").toISOString()).toBe("2026-01-01T10:05:00.000Z");
    expect(bucketStart(new Date("2026-01-01T10:59:59Z"), "1h").toISOString()).toBe("2026-01-01T10:00:00.000Z");
  });

  it("aggregates OHLCV", () => {
    const t0 = Date.parse("2026-01-01T10:00:00Z");
    const c = aggregateCandles(
      [
        { ts: t0, price: 10, volume: 1 },
        { ts: t0 + 60_000, price: 12, volume: 2 },
        { ts: t0 + 120_000, price: 9, volume: 1 },
        { ts: t0 + 300_000, price: 11, volume: 5 },
      ],
      "5m",
    );
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ open: 10, high: 12, low: 9, close: 9, volume: 4 });
    expect(c[1]).toMatchObject({ open: 11, close: 11, volume: 5 });
  });
});

describe("format", () => {
  it("formats money, prices and percentages", () => {
    expect(formatUsd(1234.5)).toBe("$1,234.50");
    expect(formatUsd(-12, { sign: true })).toBe("-$12.00");
    expect(formatUsd(12, { sign: true })).toBe("+$12.00");
    expect(formatPrice(0.000123456)).toBe("$0.0001235");
    expect(formatPrice(12.3456)).toBe("$12.346");
    expect(formatPct(3.14159)).toBe("+3.14%");
    expect(formatPct(-1)).toBe("-1.00%");
  });

  it("formats relative time", () => {
    const now = Date.parse("2026-01-01T12:00:00Z");
    expect(timeAgo(now - 2000, now)).toBe("now");
    expect(timeAgo(now - 90_000, now)).toBe("1m");
    expect(timeAgo(now - 3 * 3600_000, now)).toBe("3h");
    expect(timeAgo(now - 49 * 3600_000, now)).toBe("2d");
  });
});
