/**
 * Pluggable data-source contracts. The bundled implementations are a local
 * simulator (packages/mock-data) and embedded SQLite (packages/db). A real market
 * feed or activity indexer can be added later by implementing these.
 */
import type {
  Candle,
  CandleInterval,
  PriceUpdate,
  Token,
  TokenMarketState,
  Trade,
  TradeIntent,
  TraderProfile,
  TraderState,
} from "./types";

/** Produces the next price for each token on every engine tick. */
export interface PriceFeed {
  readonly name: string;
  nextPrices(input: { tokens: TokenMarketState[]; at: Date; step: number; dtSeconds: number }): Promise<PriceUpdate[]>;
}

/** Produces trades made by tracked traders on every engine tick. */
export interface TraderActivityFeed {
  readonly name: string;
  nextTrades(input: {
    traders: TraderState[];
    prices: ReadonlyMap<number, number>;
    /** Fractional return over roughly the last hour, per token id. */
    recentReturns: ReadonlyMap<number, number>;
    at: Date;
    step: number;
    dtSeconds: number;
  }): Promise<TradeIntent[]>;
}

/** Read-side market data used by pages and APIs. */
export interface MarketDataSource {
  listTokens(): Promise<Token[]>;
  getLatestPrices(): Promise<Map<number, number>>;
  getCandles(symbol: string, interval: CandleInterval, limit: number): Promise<Candle[]>;
}

/** Read-side trader data used by pages and APIs. */
export interface TraderDataSource {
  listTraders(): Promise<TraderProfile[]>;
  getRecentTrades(options: { limit: number; afterId?: number; traderIds?: number[] }): Promise<Trade[]>;
}

export interface SocialTradeDataSource extends MarketDataSource, TraderDataSource {
  readonly name: string;
}
