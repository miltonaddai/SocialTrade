"use client";
import { useRef } from "react";
import { commentAction } from "@/app/actions";

export function CommentForm({ tradeId }: { tradeId: number }) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      action={async (fd) => {
        await commentAction(tradeId, fd);
        ref.current?.reset();
      }}
      className="flex gap-2"
    >
      <input
        name="body"
        required
        maxLength={280}
        placeholder="Add a comment…"
        className="flex-1 rounded-xl border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent"
      />
      <button type="submit" className="rounded-xl bg-accent px-4 text-sm font-semibold text-white">
        Post
      </button>
    </form>
  );
}
