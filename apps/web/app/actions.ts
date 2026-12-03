"use server";
import { TradeError, formatQty, formatUsd, type CopySettingsInput } from "@socialtrade/core";
import {
  addComment,
  followTrader,
  markNotificationsRead,
  paperTrade,
  saveCopySettings,
  stopCopying,
  toggleLike,
  unfollowTrader,
} from "@socialtrade/db";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";

export async function toggleLikeAction(tradeId: number) {
  const user = await currentUser();
  return toggleLike(user.id, Number(tradeId));
}

export async function followAction(traderId: number, follow: boolean) {
  const user = await currentUser();
  if (follow) await followTrader(user.id, Number(traderId));
  else await unfollowTrader(user.id, Number(traderId));
  revalidatePath("/", "layout");
}

export async function saveCopyAction(traderId: number, settings: Partial<CopySettingsInput>) {
  const user = await currentUser();
  await saveCopySettings(user.id, Number(traderId), settings);
  revalidatePath("/", "layout");
  return { ok: true, message: "Copy trading is on. New trades will be mirrored." };
}

export async function stopCopyAction(traderId: number) {
  const user = await currentUser();
  await stopCopying(user.id, Number(traderId));
  revalidatePath("/", "layout");
}

export async function tradeAction(input: { symbol: string; side: "buy" | "sell"; amount?: number; quantity?: number }) {
  const user = await currentUser();
  try {
    const r = await paperTrade({ userId: user.id, symbol: String(input.symbol), side: input.side === "sell" ? "sell" : "buy", amount: input.amount, quantity: input.quantity });
    revalidatePath("/", "layout");
    const pnl = r.realizedPnl !== null ? ` · PnL ${formatUsd(r.realizedPnl, { sign: true })}` : "";
    return { ok: true, message: `${r.side === "buy" ? "Bought" : "Sold"} ${formatQty(r.quantity)} ${input.symbol} for ${formatUsd(r.notional)}${pnl}` };
  } catch (err) {
    if (err instanceof TradeError) return { ok: false, message: err.message };
    throw err;
  }
}

export async function commentAction(tradeId: number, form: FormData) {
  const user = await currentUser();
  const body = String(form.get("body") ?? "");
  if (!body.trim()) return;
  await addComment(user.id, Number(tradeId), body);
  revalidatePath(`/trades/${tradeId}`);
}

export async function markReadAction() {
  const user = await currentUser();
  await markNotificationsRead(user.id);
}
