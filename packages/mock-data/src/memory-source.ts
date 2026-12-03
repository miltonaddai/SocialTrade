import type { Candle, CandleInterval, SocialTradeDataSource, Token, Trade, TraderProfile } from "@socialtrade/core";
import { fakeAddress } from "./catalog";
import type { HistoryResult, SimToken, SimTrader } from "./history";

/**
 * Read-only data source over an in-memory simulation. Useful for tests,
 * storybook-style previews, or running UI pieces without a database.
 */
export class InMemoryDataSource implements SocialTradeDataSource {
  readonly name = "in-memory-simulator";
  private readonly trades: Trade[];

  constructor(
    private readonly tokens: SimToken[],
    private readonly traders: SimTrader[],
    private readonly history: HistoryResult,
  ) {
    this.trades = history.trades.map((t, i) => ({
      id: i + 1,
      traderId: t.traderId,
      userId: null,
      tokenId: t.tokenId,
      side: t.side,
      quantity: t.quantity,
      price: t.price,
      notional: t.notional,
      realizedPnl: t.realizedPnl,
      source: "sim",
      copiedFromTradeId: null,
      createdAt: t.createdAt,
    }));
  }

  async listTokens(): Promise<Token[]> {
    return this.tokens.map((t) => ({
      id: t.id,
      symbol: t.symbol,
      name: t.name,
      description: t.description,
      color: t.color,
      contractAddress: fakeAddress("MOCK", t.id),
      lastPrice: this.history.prices.get(t.id) ?? t.initialPrice,
    }));
  }

  async getLatestPrices(): Promise<Map<number, number>> {
    return new Map(this.history.prices);
  }

  async getCandles(symbol: string, interval: CandleInterval, limit: number): Promise<Candle[]> {
    const token = this.tokens.find((t) => t.symbol === symbol);
    if (!token) return [];
    return this.history.candles.filter((c) => c.tokenId === token.id && c.interval === interval).slice(-limit);
  }

  async listTraders(): Promise<TraderProfile[]> {
    return this.traders.map((t) => ({
      id: t.id,
      handle: t.handle,
      displayName: t.displayName,
      bio: t.bio,
      avatarSeed: t.handle,
      wallet: fakeAddress("DEMO", t.id),
      style: t.style,
    }));
  }

  async getRecentTrades(options: { limit: number; afterId?: number; traderIds?: number[] }): Promise<Trade[]> {
    return this.trades
      .filter((t) => (options.afterId === undefined || t.id > options.afterId) && (!options.traderIds || options.traderIds.includes(t.traderId!)))
      .slice(-options.limit)
      .reverse();
  }
}
