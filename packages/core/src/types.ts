/** Core domain types shared by the simulator, the database layer and the web app. */

export type TradeSide = "buy" | "sell";
export type TradeSource = "sim" | "manual" | "copy";
export type CandleInterval = "5m" | "1h";
export type LeaderboardRange = "24h" | "7d" | "all";
export type CopyMode = "fixed" | "percent";
export type TraderStyle = "momentum" | "contrarian" | "whale" | "scalper" | "hodler" | "random";

export interface Token {
  id: number;
  symbol: string;
  name: string;
  description: string;
  contractAddress: string;
  color: string;
  lastPrice: number;
}

export interface TokenMarketState {
  id: number;
  symbol: string;
  price: number;
  anchorPrice: number;
  /** Volatility per sqrt(minute), e.g. 0.003 = 0.3%. */
  volatility: number;
}

export interface PriceUpdate {
  tokenId: number;
  price: number;
  volume: number;
}

export interface Candle {
  bucketStart: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PricePoint {
  ts: Date;
  price: number;
}

export interface TraderProfile {
  id: number;
  handle: string;
  displayName: string;
  bio: string;
  avatarSeed: string;
  wallet: string;
  style: TraderStyle;
}

export interface PositionState {
  quantity: number;
  avgCost: number;
  realizedPnl: number;
}

export interface HoldingState extends PositionState {
  tokenId: number;
}

/** Everything a trading strategy needs to know about one simulated trader. */
export interface TraderState {
  id: number;
  style: TraderStyle;
  cash: number;
  /** Expected trades per hour before any activity boost. */
  activity: number;
  /** 0..1, how often decisions follow the trader's signal instead of noise. */
  skill: number;
  /** 0..1, share of cash risked per buy. */
  risk: number;
  holdings: HoldingState[];
}

export interface TradeIntent {
  traderId: number;
  tokenId: number;
  side: TradeSide;
  /** Cash amount for buys. */
  notional?: number;
  /** Share of current holding to sell (0..1] for sells. */
  sellFraction?: number;
}

export interface Trade {
  id: number;
  traderId: number | null;
  userId: number | null;
  tokenId: number;
  side: TradeSide;
  quantity: number;
  price: number;
  notional: number;
  realizedPnl: number | null;
  source: TradeSource;
  copiedFromTradeId: number | null;
  createdAt: Date;
}

export interface CopySettingsInput {
  enabled: boolean;
  mode: CopyMode;
  /** Cash per copied buy when mode is "fixed". */
  fixedAmount: number;
  /** Percent of the trader's buy notional when mode is "percent" (e.g. 10 = 10%). */
  percent: number;
  /** Optional cap on any single copied buy. */
  maxPerTrade: number | null;
  /** Mirror the trader's sells proportionally. */
  copySells: boolean;
}

export interface TraderStats {
  traderId: number;
  pnl: number;
  pnlPct: number;
  winRate: number | null;
  trades: number;
  followers: number;
}
