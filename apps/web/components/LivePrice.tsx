"use client";
import { formatPct, formatPrice } from "@socialtrade/core";
import { useState } from "react";
import { useLive } from "./LiveProvider";
import { cx, pnlColor } from "./ui";

/** Price that follows the live stream and flashes green/red on change. */
export function LivePrice({ symbol, initial, className }: { symbol: string; initial: number; className?: string }) {
  const { prices } = useLive();
  const price = prices[symbol] ?? initial;
  const [prev, setPrev] = useState(price);
  const [flash, setFlash] = useState<{ dir: "up" | "down"; n: number } | null>(null);
  if (price !== prev) {
    setPrev(price);
    setFlash({ dir: price > prev ? "up" : "down", n: (flash?.n ?? 0) + 1 });
  }
  return (
    <span key={flash?.n} className={cx("rounded px-0.5 tabular-nums", flash && (flash.dir === "up" ? "flash-up" : "flash-down"), className)}>
      {formatPrice(price)}
    </span>
  );
}

/** % change vs a reference price, following live prices. */
export function LiveChange({ symbol, initial, reference, className }: { symbol: string; initial: number; reference: number | null; className?: string }) {
  const { prices } = useLive();
  const price = prices[symbol] ?? initial;
  const pct = reference ? (price / reference - 1) * 100 : 0;
  return <span className={cx("tabular-nums", pnlColor(pct), className)}>{formatPct(pct)}</span>;
}
