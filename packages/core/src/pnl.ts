import type { HoldingState, PositionState, TradeSide } from "./types";

/** Quantities below this are treated as zero to absorb floating point dust. */
export const QTY_EPSILON = 1e-9;

export class TradeError extends Error {
  constructor(
    public readonly code: "insufficient_balance" | "insufficient_quantity" | "invalid_amount" | "invalid_price",
    message: string,
  ) {
    super(message);
    this.name = "TradeError";
  }
}

export function emptyPosition(): PositionState {
  return { quantity: 0, avgCost: 0, realizedPnl: 0 };
}

/** Buy `quantity` at `price`, updating the average cost basis. */
export function applyBuy(position: PositionState, quantity: number, price: number): PositionState {
  if (!(quantity > 0)) throw new TradeError("invalid_amount", "Buy quantity must be positive");
  if (!(price > 0)) throw new TradeError("invalid_price", "Price must be positive");
  const newQty = position.quantity + quantity;
  const avgCost = (position.quantity * position.avgCost + quantity * price) / newQty;
  return { quantity: newQty, avgCost, realizedPnl: position.realizedPnl };
}

/** Sell `quantity` at `price`. Realized PnL uses the average cost basis; the basis itself is unchanged. */
export function applySell(
  position: PositionState,
  quantity: number,
  price: number,
): { position: PositionState; realizedPnl: number } {
  if (!(quantity > 0)) throw new TradeError("invalid_amount", "Sell quantity must be positive");
  if (!(price > 0)) throw new TradeError("invalid_price", "Price must be positive");
  if (quantity > position.quantity + QTY_EPSILON) {
    throw new TradeError("insufficient_quantity", "Cannot sell more than the position holds");
  }
  const sold = Math.min(quantity, position.quantity);
  const realizedPnl = (price - position.avgCost) * sold;
  const remaining = position.quantity - sold;
  const flat = remaining <= QTY_EPSILON;
  return {
    realizedPnl,
    position: {
      quantity: flat ? 0 : remaining,
      avgCost: flat ? 0 : position.avgCost,
      realizedPnl: position.realizedPnl + realizedPnl,
    },
  };
}

export function unrealizedPnl(position: PositionState, price: number): number {
  if (position.quantity <= QTY_EPSILON) return 0;
  return (price - position.avgCost) * position.quantity;
}

export function unrealizedPnlPct(position: PositionState, price: number): number {
  if (position.quantity <= QTY_EPSILON || position.avgCost <= 0) return 0;
  return (price / position.avgCost - 1) * 100;
}

export interface PaperTradeInput {
  side: TradeSide;
  cash: number;
  position: PositionState;
  price: number;
  /** For buys: cash to spend. */
  notional?: number;
  /** For sells (or buys by size): token quantity. */
  quantity?: number;
}

export interface PaperTradeResult {
  cash: number;
  position: PositionState;
  quantity: number;
  notional: number;
  realizedPnl: number | null;
}

/** Execute a fee-free paper trade against a cash balance and a position. */
export function executePaperTrade(input: PaperTradeInput): PaperTradeResult {
  const { side, cash, position, price } = input;
  if (!(price > 0)) throw new TradeError("invalid_price", "Price must be positive");
  if (side === "buy") {
    const notional = input.notional ?? (input.quantity ?? 0) * price;
    if (!(notional > 0)) throw new TradeError("invalid_amount", "Amount must be positive");
    if (notional > cash + 1e-6) throw new TradeError("insufficient_balance", "Not enough paper balance");
    const quantity = notional / price;
    return {
      cash: Math.max(0, cash - notional),
      position: applyBuy(position, quantity, price),
      quantity,
      notional,
      realizedPnl: null,
    };
  }
  const quantity = input.quantity ?? (input.notional ?? 0) / price;
  const sell = applySell(position, quantity, price);
  const sold = Math.min(quantity, position.quantity);
  const notional = sold * price;
  return { cash: cash + notional, position: sell.position, quantity: sold, notional, realizedPnl: sell.realizedPnl };
}

export interface PortfolioSummary {
  cash: number;
  marketValue: number;
  equity: number;
  costBasis: number;
  unrealizedPnl: number;
  realizedPnl: number;
  totalPnl: number;
  totalPnlPct: number;
}

export function summarizePortfolio(
  cash: number,
  startingBalance: number,
  holdings: HoldingState[],
  prices: ReadonlyMap<number, number> | Record<number, number>,
): PortfolioSummary {
  const priceOf = (id: number) => (prices instanceof Map ? prices.get(id) : (prices as Record<number, number>)[id]) ?? 0;
  let marketValue = 0;
  let costBasis = 0;
  let unrealized = 0;
  let realized = 0;
  for (const h of holdings) {
    const p = priceOf(h.tokenId);
    realized += h.realizedPnl;
    if (h.quantity <= QTY_EPSILON) continue;
    marketValue += h.quantity * p;
    costBasis += h.quantity * h.avgCost;
    unrealized += unrealizedPnl(h, p);
  }
  const equity = cash + marketValue;
  const totalPnl = equity - startingBalance;
  return {
    cash,
    marketValue,
    equity,
    costBasis,
    unrealizedPnl: unrealized,
    realizedPnl: realized,
    totalPnl,
    totalPnlPct: startingBalance > 0 ? (totalPnl / startingBalance) * 100 : 0,
  };
}

/** Share of closed (sell) trades with a positive realized PnL, or null when there are none. */
export function winRate(realizedPnls: ReadonlyArray<number | null>): number | null {
  const closed = realizedPnls.filter((p): p is number => p !== null);
  if (closed.length === 0) return null;
  return (closed.filter((p) => p > 0).length / closed.length) * 100;
}
