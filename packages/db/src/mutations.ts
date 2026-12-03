import { DEFAULT_COPY_SETTINGS, TradeError, type CopySettingsInput, type TradeSide } from "@socialtrade/core";
import { one, run, transaction } from "./client";
import { placeUserTrade, type ExecutedTrade } from "./trading";

export async function followTrader(userId: number, traderId: number): Promise<void> {
  run(`insert or ignore into follows (user_id, trader_id, created_at) values (?, ?, ?)`, userId, traderId, Date.now());
}

/** Unfollowing also pauses copy trading for that trader. */
export async function unfollowTrader(userId: number, traderId: number): Promise<void> {
  transaction(() => {
    run(`delete from follows where user_id = ? and trader_id = ?`, userId, traderId);
    run(`update copy_settings set enabled = 0, updated_at = ? where user_id = ? and trader_id = ?`, Date.now(), userId, traderId);
  });
}

export async function toggleLike(userId: number, tradeId: number): Promise<{ liked: boolean; count: number }> {
  return transaction(() => {
    const removed = run(`delete from likes where trade_id = ? and user_id = ?`, tradeId, userId).changes;
    if (removed === 0) run(`insert or ignore into likes (trade_id, user_id, created_at) values (?, ?, ?)`, tradeId, userId, Date.now());
    const row = one<{ n: number }>(`select count(*) as n from likes where trade_id = ?`, tradeId);
    return { liked: removed === 0, count: row?.n ?? 0 };
  });
}

export const MAX_COMMENT_LENGTH = 280;

export async function addComment(userId: number, tradeId: number, body: string): Promise<void> {
  const text = body.trim().slice(0, MAX_COMMENT_LENGTH);
  if (!text) throw new Error("Comment is empty");
  if (!one(`select id from trades where id = ?`, tradeId)) throw new Error("Trade not found");
  run(`insert into comments (trade_id, user_id, body, created_at) values (?, ?, ?, ?)`, tradeId, userId, text, Date.now());
}

export function normalizeCopySettings(input: Partial<CopySettingsInput>): CopySettingsInput {
  const n = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback);
  const mode = input.mode === "percent" ? "percent" : "fixed";
  const maxPerTrade = input.maxPerTrade === null || input.maxPerTrade === undefined || !(input.maxPerTrade > 0) ? null : input.maxPerTrade;
  return {
    enabled: input.enabled ?? DEFAULT_COPY_SETTINGS.enabled,
    mode,
    fixedAmount: Math.min(1_000_000, n(input.fixedAmount, DEFAULT_COPY_SETTINGS.fixedAmount)),
    percent: Math.min(100, n(input.percent, DEFAULT_COPY_SETTINGS.percent)),
    maxPerTrade,
    copySells: input.copySells ?? DEFAULT_COPY_SETTINGS.copySells,
  };
}

/** Create or update copy settings (and follow the trader). */
export async function saveCopySettings(userId: number, traderId: number, input: Partial<CopySettingsInput>): Promise<void> {
  const s = normalizeCopySettings(input);
  const now = Date.now();
  transaction(() => {
    run(
      `insert into copy_settings (user_id, trader_id, enabled, mode, fixed_amount, percent, max_per_trade, copy_sells, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (user_id, trader_id) do update set enabled = excluded.enabled, mode = excluded.mode,
         fixed_amount = excluded.fixed_amount, percent = excluded.percent, max_per_trade = excluded.max_per_trade,
         copy_sells = excluded.copy_sells, updated_at = excluded.updated_at`,
      userId,
      traderId,
      s.enabled,
      s.mode,
      s.fixedAmount,
      s.percent,
      s.maxPerTrade,
      s.copySells,
      now,
      now,
    );
    if (s.enabled) run(`insert or ignore into follows (user_id, trader_id, created_at) values (?, ?, ?)`, userId, traderId, now);
  });
}

export async function stopCopying(userId: number, traderId: number): Promise<void> {
  run(`update copy_settings set enabled = 0, updated_at = ? where user_id = ? and trader_id = ?`, Date.now(), userId, traderId);
}

export async function markNotificationsRead(userId: number): Promise<void> {
  run(`update notifications set read_at = ? where user_id = ? and read_at is null`, Date.now(), userId);
}

export async function paperTrade(input: {
  userId: number;
  symbol: string;
  side: TradeSide;
  /** Cash for buys. */
  amount?: number;
  /** Token quantity for sells. */
  quantity?: number;
}): Promise<ExecutedTrade> {
  const token = one<{ id: number }>(`select id from tokens where symbol = ?`, input.symbol);
  if (!token) throw new TradeError("invalid_amount", "Unknown token");
  return placeUserTrade({
    userId: input.userId,
    tokenId: token.id,
    side: input.side,
    notional: input.side === "buy" ? input.amount : undefined,
    quantity: input.side === "sell" ? input.quantity : undefined,
  });
}
