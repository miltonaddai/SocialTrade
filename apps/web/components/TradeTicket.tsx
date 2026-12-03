"use client";
import { formatPrice, formatQty, formatUsd } from "@socialtrade/core";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { tradeAction } from "@/app/actions";
import { useLive } from "./LiveProvider";
import { cx } from "./ui";

export function TradeTicket({ symbol, initialPrice, cash, holding }: { symbol: string; initialPrice: number; cash: number; holding: number }) {
  const router = useRouter();
  const { prices } = useLive();
  const price = prices[symbol] ?? initialPrice;
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const n = Number(value);
  const valid = value !== "" && Number.isFinite(n) && n > 0;
  const estimate = side === "buy" ? (valid ? n / price : 0) : valid ? n * price : 0;

  const presets =
    side === "buy"
      ? [25, 100, 250, 1000].map((v) => ({ label: `$${v}`, value: String(v) })).concat([{ label: "Max", value: String(Math.floor(cash * 100) / 100) }])
      : [0.25, 0.5, 1].map((f) => ({ label: `${f * 100}%`, value: String(holding * f) }));

  const submit = () =>
    start(async () => {
      setMsg(null);
      const r = await tradeAction({ symbol, side, amount: side === "buy" ? n : undefined, quantity: side === "sell" ? n : undefined });
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) {
        setValue("");
        router.refresh();
      }
    });

  return (
    <div className="rounded-2xl border border-line bg-surface p-4" data-testid="trade-ticket">
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
        {(["buy", "sell"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setSide(s);
              setValue("");
              setMsg(null);
            }}
            className={cx(
              "rounded-lg py-2 text-sm font-semibold capitalize",
              side === s ? (s === "buy" ? "bg-up text-black" : "bg-down text-white") : "text-muted",
            )}
          >
            {s}
          </button>
        ))}
      </div>
      <label className="block text-xs text-muted" htmlFor="ticket-amount">
        {side === "buy" ? "Amount (paper USD)" : `Quantity (${symbol})`}
      </label>
      <input
        id="ticket-amount"
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ""))}
        placeholder="0.00"
        className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-3 text-lg font-semibold tabular-nums outline-none focus:border-accent"
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button key={p.label} type="button" onClick={() => setValue(p.value)} className="rounded-lg bg-surface-2 px-2.5 py-1 text-xs text-muted hover:text-white">
            {p.label}
          </button>
        ))}
      </div>
      <div className="mt-3 space-y-1 text-xs text-muted">
        <div className="flex justify-between">
          <span>Price</span>
          <span className="tabular-nums text-white">{formatPrice(price)}</span>
        </div>
        <div className="flex justify-between">
          <span>{side === "buy" ? "You get (est.)" : "You receive (est.)"}</span>
          <span className="tabular-nums text-white">{side === "buy" ? `${formatQty(estimate)} ${symbol}` : formatUsd(estimate)}</span>
        </div>
        <div className="flex justify-between">
          <span>{side === "buy" ? "Paper balance" : "You hold"}</span>
          <span className="tabular-nums">{side === "buy" ? formatUsd(cash) : `${formatQty(holding)} ${symbol}`}</span>
        </div>
      </div>
      <button
        type="button"
        disabled={!valid || pending}
        onClick={submit}
        className={cx(
          "mt-4 w-full rounded-xl py-3 font-semibold transition disabled:opacity-40",
          side === "buy" ? "bg-up text-black" : "bg-down text-white",
        )}
      >
        {pending ? "Placing…" : `${side === "buy" ? "Buy" : "Sell"} $${symbol} (paper)`}
      </button>
      {msg && <p className={cx("mt-2 text-center text-sm", msg.ok ? "text-up" : "text-down")}>{msg.text}</p>}
    </div>
  );
}
