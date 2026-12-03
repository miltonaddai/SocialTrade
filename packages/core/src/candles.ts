import type { Candle, CandleInterval } from "./types";

export const INTERVAL_MS: Record<CandleInterval, number> = {
  "5m": 5 * 60_000,
  "1h": 60 * 60_000,
};

export function bucketStart(ts: Date | number, interval: CandleInterval): Date {
  const ms = typeof ts === "number" ? ts : ts.getTime();
  const size = INTERVAL_MS[interval];
  return new Date(Math.floor(ms / size) * size);
}

/** Fold a price into an existing candle (or start a new one). */
export function mergeIntoCandle(candle: Candle | undefined, bucket: Date, price: number, volume: number): Candle {
  if (!candle) return { bucketStart: bucket, open: price, high: price, low: price, close: price, volume };
  return {
    bucketStart: candle.bucketStart,
    open: candle.open,
    high: Math.max(candle.high, price),
    low: Math.min(candle.low, price),
    close: price,
    volume: candle.volume + volume,
  };
}

/** Aggregate time-ordered price points into candles of the given interval. */
export function aggregateCandles(
  points: ReadonlyArray<{ ts: Date | number; price: number; volume?: number }>,
  interval: CandleInterval,
): Candle[] {
  const out: Candle[] = [];
  let current: Candle | undefined;
  for (const p of points) {
    const b = bucketStart(p.ts, interval);
    if (current && current.bucketStart.getTime() !== b.getTime()) {
      out.push(current);
      current = undefined;
    }
    current = mergeIntoCandle(current, b, p.price, p.volume ?? 0);
  }
  if (current) out.push(current);
  return out;
}
