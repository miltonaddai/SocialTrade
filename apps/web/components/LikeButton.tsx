"use client";
import { useOptimistic, useState, useTransition } from "react";
import { toggleLikeAction } from "@/app/actions";
import { HeartIcon } from "./Icons";
import { cx } from "./ui";

export function LikeButton({ tradeId, liked, count }: { tradeId: number; liked: boolean; count: number }) {
  // Confirmed server state; live feed items are client-only so they can't rely on revalidation.
  const [confirmed, setConfirmed] = useState({ liked, count });
  const [state, setOptimistic] = useOptimistic(confirmed);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={state.liked}
      aria-label={state.liked ? "Unlike" : "Like"}
      onClick={() =>
        start(async () => {
          setOptimistic({ liked: !state.liked, count: state.count + (state.liked ? -1 : 1) });
          const result = await toggleLikeAction(tradeId);
          setConfirmed(result);
        })
      }
      className={cx("flex items-center gap-1.5 rounded-full px-2 py-1 text-sm transition hover:bg-surface-2", state.liked ? "text-down" : "text-muted")}
    >
      <HeartIcon className="h-[18px] w-[18px]" filled={state.liked} />
      <span className="tabular-nums">{state.count}</span>
    </button>
  );
}
