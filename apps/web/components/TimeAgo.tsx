"use client";
import { timeAgo } from "@socialtrade/core";
import { useEffect, useState } from "react";

export function TimeAgo({ ts }: { ts: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return (
    <time dateTime={new Date(ts).toISOString()} suppressHydrationWarning>
      {timeAgo(ts, now ?? ts)}
    </time>
  );
}
