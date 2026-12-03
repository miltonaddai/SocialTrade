import { DEFAULT_COPY_SETTINGS, TradeError, type CopySettingsInput, type TradeSide } from "@socialtrade/core";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "./client";
import { comments, copySettings, follows, likes, notifications, tokens, trades } from "./schema";
import { placeUserTrade, type ExecutedTrade } from "./trading";

export async function followTrader(userId: number, traderId: number): Promise<void> {
  await getDb().insert(follows).values({ userId, traderId }).onConflictDoNothing();
}

/** Unfollowing also pauses copy trading for that trader. */
export async function unfollowTrader(userId: number, traderId: number): Promise<void> {
  const db = getDb();
  await db.delete(follows).where(and(eq(follows.userId, userId), eq(follows.traderId, traderId)));
  await db
    .update(copySettings)
    .set({ enabled: false, updatedAt: new Date() })
    .where(and(eq(copySettings.userId, userId), eq(copySettings.traderId, traderId)));
}

export async function toggleLike(userId: number, tradeId: number): Promise<{ liked: boolean; count: number }> {
  const db = getDb();
  const removed = await db
    .delete(likes)
    .where(and(eq(likes.tradeId, tradeId), eq(likes.userId, userId)))
    .returning({ id: likes.id });
  if (removed.length === 0) await db.insert(likes).values({ tradeId, userId }).onConflictDoNothing();
  const [row] = await db.execute<{ n: number }>(sql`select count(*)::int as n from likes where trade_id = ${tradeId}`);
  return { liked: removed.length === 0, count: row?.n ?? 0 };
}

export const MAX_COMMENT_LENGTH = 280;

export async function addComment(userId: number, tradeId: number, body: string): Promise<void> {
  const text = body.trim().slice(0, MAX_COMMENT_LENGTH);
  if (!text) throw new Error("Comment is empty");
  const [trade] = await getDb().select({ id: trades.id }).from(trades).where(eq(trades.id, tradeId));
  if (!trade) throw new Error("Trade not found");
  await getDb().insert(comments).values({ tradeId, userId, body: text });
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
  const db = getDb();
  await db
    .insert(copySettings)
    .values({ userId, traderId, ...s })
    .onConflictDoUpdate({ target: [copySettings.userId, copySettings.traderId], set: { ...s, updatedAt: new Date() } });
  if (s.enabled) await followTrader(userId, traderId);
}

export async function stopCopying(userId: number, traderId: number): Promise<void> {
  await getDb()
    .update(copySettings)
    .set({ enabled: false, updatedAt: new Date() })
    .where(and(eq(copySettings.userId, userId), eq(copySettings.traderId, traderId)));
}

export async function markNotificationsRead(userId: number): Promise<void> {
  await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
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
  const db = getDb();
  const [token] = await db.select({ id: tokens.id }).from(tokens).where(eq(tokens.symbol, input.symbol));
  if (!token) throw new TradeError("invalid_amount", "Unknown token");
  return placeUserTrade(db, {
    userId: input.userId,
    tokenId: token.id,
    side: input.side,
    notional: input.side === "buy" ? input.amount : undefined,
    quantity: input.side === "sell" ? input.quantity : undefined,
  });
}
