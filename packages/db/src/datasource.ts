import type { Candle, CandleInterval, SocialTradeDataSource, Token, Trade, TraderProfile, TraderStyle } from "@socialtrade/core";
import { all } from "./client";

/** SocialTradeDataSource backed by the local embedded SQLite database. */
export class SqliteDataSource implements SocialTradeDataSource {
  readonly name = "sqlite";

  async listTokens(): Promise<Token[]> {
    return all<Token>(
      `select id, symbol, name, description, contract_address as contractAddress, color, last_price as lastPrice from tokens order by id`,
    );
  }

  async getLatestPrices(): Promise<Map<number, number>> {
    const rows = all<{ id: number; price: number }>(`select id, last_price as price from tokens`);
    return new Map(rows.map((r) => [r.id, r.price]));
  }

  async getCandles(symbol: string, interval: CandleInterval, limit: number): Promise<Candle[]> {
    const rows = all<Omit<Candle, "bucketStart"> & { bucketStart: number }>(
      `select c.bucket_start as bucketStart, c.open, c.high, c.low, c.close, c.volume
       from candles c join tokens k on k.id = c.token_id
       where k.symbol = ? and c.interval = ? order by c.bucket_start desc limit ?`,
      symbol,
      interval,
      limit,
    );
    return rows.reverse().map((r) => ({ ...r, bucketStart: new Date(r.bucketStart) }));
  }

  async listTraders(): Promise<TraderProfile[]> {
    const rows = all<Omit<TraderProfile, "style"> & { style: string }>(
      `select id, handle, display_name as displayName, bio, avatar_seed as avatarSeed, wallet, style from traders order by id`,
    );
    return rows.map((r) => ({ ...r, style: r.style as TraderStyle }));
  }

  async getRecentTrades(options: { limit: number; afterId?: number; traderIds?: number[] }): Promise<Trade[]> {
    const rows = all<Omit<Trade, "createdAt"> & { createdAt: number }>(
      `select id, trader_id as traderId, user_id as userId, token_id as tokenId, side, quantity, price, notional,
         realized_pnl as realizedPnl, source, copied_from_trade_id as copiedFromTradeId, created_at as createdAt
       from trades
       where trader_id is not null and (? is null or id > ?)
         and (? is null or trader_id in (select value from json_each(?)))
       order by id desc limit ?`,
      options.afterId,
      options.afterId,
      options.traderIds ? 1 : null,
      JSON.stringify(options.traderIds ?? []),
      options.limit,
    );
    return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt) }));
  }
}
