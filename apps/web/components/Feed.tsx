"use client";
import type { FeedItem } from "@socialtrade/db/queries";
import { useMemo, useState, useTransition } from "react";
import { FeedCard } from "./FeedCard";
import { useLive } from "./LiveProvider";
import { Empty } from "./ui";

/**
 * Server-rendered trades plus live trades from the stream that match this
 * feed's trader filter (null = everyone), with "load more" pagination.
 */
export function Feed({
  initial,
  traderIds,
  tab,
  tokenId,
  emptyText = "No trades yet.",
  pageSize = 30,
}: {
  initial: FeedItem[];
  traderIds: number[] | null;
  tab: string;
  tokenId?: number;
  emptyText?: string;
  pageSize?: number;
}) {
  const live = useLive();
  const [older, setOlder] = useState<FeedItem[]>([]);
  const [done, setDone] = useState(initial.length < pageSize);
  const [pending, start] = useTransition();
  const maxInitial = initial[0]?.id ?? 0;

  const fresh = useMemo(() => {
    const allowed = traderIds ? new Set(traderIds) : null;
    return live.trades.filter(
      (t) => t.id > maxInitial && (!allowed || allowed.has(t.traderId)) && (tokenId === undefined || t.tokenId === tokenId),
    );
  }, [live.trades, traderIds, maxInitial, tokenId]);

  const items = [...fresh, ...initial, ...older];
  const loadMore = () =>
    start(async () => {
      const last = items[items.length - 1];
      if (!last) return;
      const params = new URLSearchParams({ tab, before: String(last.id) });
      if (traderIds && tab === "trader") params.set("traders", traderIds.join(","));
      if (tokenId !== undefined) params.set("token", String(tokenId));
      const res = await fetch(`/api/feed?${params}`);
      const next = (await res.json()) as FeedItem[];
      setOlder((o) => [...o, ...next]);
      if (next.length < pageSize) setDone(true);
    });

  if (items.length === 0) return <Empty>{emptyText}</Empty>;
  return (
    <div>
      {items.map((item) => (
        <FeedCard key={item.id} item={item} fresh={item.id > maxInitial} />
      ))}
      {!done && (
        <button
          type="button"
          onClick={loadMore}
          disabled={pending}
          className="my-4 w-full rounded-xl border border-line py-3 text-sm text-muted hover:text-white disabled:opacity-50"
        >
          {pending ? "Loading…" : "Load more"}
        </button>
      )}
    </div>
  );
}
