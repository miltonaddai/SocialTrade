import type { Candle, CandleInterval, SocialTradeDataSource, Token, Trade, TraderProfile, TraderStyle } from "@socialtrade/core";
import { and, desc, eq, gt, inArray, isNotNull, type SQL } from "drizzle-orm";
import { getDb } from "./client";
import { candles, tokens, trades, traders } from "./schema";

/** SocialTradeDataSource backed by the local PostgreSQL database. */
export class PostgresDataSource implements SocialTradeDataSource {
  readonly name = "postgres";

  async listTokens(): Promise<Token[]> {
    const rows = await getDb().select().from(tokens).orderBy(tokens.id);
    return rows.map((t) => ({
      id: t.id,
      symbol: t.symbol,
      name: t.name,
      description: t.description,
      contractAddress: t.contractAddress,
      color: t.color,
      lastPrice: t.lastPrice,
    }));
  }

  async getLatestPrices(): Promise<Map<number, number>> {
    const rows = await getDb().select({ id: tokens.id, price: tokens.lastPrice }).from(tokens);
    return new Map(rows.map((r) => [r.id, r.price]));
  }

  async getCandles(symbol: string, interval: CandleInterval, limit: number): Promise<Candle[]> {
    const rows = await getDb()
      .select({
        bucketStart: candles.bucketStart,
        open: candles.open,
        high: candles.high,
        low: candles.low,
        close: candles.close,
        volume: candles.volume,
      })
      .from(candles)
      .innerJoin(tokens, eq(tokens.id, candles.tokenId))
      .where(and(eq(tokens.symbol, symbol), eq(candles.interval, interval)))
      .orderBy(desc(candles.bucketStart))
      .limit(limit);
    return rows.reverse();
  }

  async listTraders(): Promise<TraderProfile[]> {
    const rows = await getDb().select().from(traders).orderBy(traders.id);
    return rows.map((t) => ({
      id: t.id,
      handle: t.handle,
      displayName: t.displayName,
      bio: t.bio,
      avatarSeed: t.avatarSeed,
      wallet: t.wallet,
      style: t.style as TraderStyle,
    }));
  }

  async getRecentTrades(options: { limit: number; afterId?: number; traderIds?: number[] }): Promise<Trade[]> {
    const conds: SQL[] = [isNotNull(trades.traderId)];
    if (options.afterId !== undefined) conds.push(gt(trades.id, options.afterId));
    if (options.traderIds) conds.push(inArray(trades.traderId, options.traderIds));
    const rows = await getDb()
      .select()
      .from(trades)
      .where(and(...conds))
      .orderBy(desc(trades.id))
      .limit(options.limit);
    return rows.map((r) => ({
      id: r.id,
      traderId: r.traderId,
      userId: r.userId,
      tokenId: r.tokenId,
      side: r.side,
      quantity: r.quantity,
      price: r.price,
      notional: r.notional,
      realizedPnl: r.realizedPnl,
      source: r.source,
      copiedFromTradeId: r.copiedFromTradeId,
      createdAt: r.createdAt,
    }));
  }
}
