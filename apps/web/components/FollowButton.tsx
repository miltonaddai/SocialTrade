"use client";
import { useOptimistic, useTransition } from "react";
import { followAction } from "@/app/actions";
import { cx } from "./ui";

export function FollowButton({ traderId, following, size = "md" }: { traderId: number; following: boolean; size?: "sm" | "md" }) {
  const [state, setState] = useOptimistic(following);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          setState(!state);
          await followAction(traderId, !state);
        })
      }
      className={cx(
        "rounded-full font-semibold transition",
        size === "sm" ? "px-3 py-1 text-xs" : "px-4 py-2 text-sm",
        state ? "border border-line bg-transparent text-white hover:border-down hover:text-down" : "bg-white text-black hover:bg-white/85",
      )}
    >
      {state ? "Following" : "Follow"}
    </button>
  );
}
