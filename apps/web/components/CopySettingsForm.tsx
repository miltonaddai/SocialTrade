"use client";
import type { CopySettingsView } from "@socialtrade/db/queries";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveCopyAction, stopCopyAction } from "@/app/actions";
import { CopyIcon } from "./Icons";
import { cx } from "./ui";

export function CopySettingsForm({
  traderId,
  handle,
  existing,
  defaultOpen,
}: {
  traderId: number;
  handle: string;
  existing: CopySettingsView | null;
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const active = Boolean(existing?.enabled);
  const [open, setOpen] = useState(Boolean(defaultOpen) || active);
  const [mode, setMode] = useState<"fixed" | "percent">(existing?.mode ?? "fixed");
  const [fixedAmount, setFixed] = useState(String(existing?.fixedAmount ?? 100));
  const [percent, setPercent] = useState(String(existing?.percent ?? 10));
  const [maxPerTrade, setMax] = useState(existing?.maxPerTrade ? String(existing.maxPerTrade) : "500");
  const [copySells, setCopySells] = useState(existing?.copySells ?? true);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const r = await saveCopyAction(traderId, {
        enabled: true,
        mode,
        fixedAmount: Number(fixedAmount),
        percent: Number(percent),
        maxPerTrade: maxPerTrade === "" ? null : Number(maxPerTrade),
        copySells,
      });
      setMsg(r.message);
      router.refresh();
    });
  const stop = () =>
    start(async () => {
      await stopCopyAction(traderId);
      setMsg("Copy trading paused.");
      router.refresh();
    });

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3 font-semibold text-white hover:bg-accent/90">
        <CopyIcon className="h-5 w-5" /> Copy @{handle}
      </button>
    );
  }

  const input = "mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 tabular-nums outline-none focus:border-accent";
  return (
    <div id="copy" className="scroll-mt-20 rounded-2xl border border-accent/40 bg-accent/[0.06] p-4" data-testid="copy-settings">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Copy trading</h3>
        <span className={cx("rounded-full px-2 py-0.5 text-xs font-semibold", active ? "bg-up/15 text-up" : "bg-surface-2 text-muted")}>
          {active ? "Active" : "Off"}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">Every new trade by @{handle} is mirrored into your paper portfolio.</p>

      <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
        {(["fixed", "percent"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={cx("rounded-lg py-1.5 text-sm", mode === m ? "bg-accent text-white" : "text-muted")}>
            {m === "fixed" ? "Fixed amount" : "% of their size"}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {mode === "fixed" ? (
          <label className="text-xs text-muted">
            Per trade (USD)
            <input className={input} inputMode="decimal" value={fixedAmount} onChange={(e) => setFixed(e.target.value.replace(/[^0-9.]/g, ""))} />
          </label>
        ) : (
          <label className="text-xs text-muted">
            % of trader size
            <input className={input} inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value.replace(/[^0-9.]/g, ""))} />
          </label>
        )}
        <label className="text-xs text-muted">
          Max per trade (USD)
          <input className={input} inputMode="decimal" placeholder="No cap" value={maxPerTrade} onChange={(e) => setMax(e.target.value.replace(/[^0-9.]/g, ""))} />
        </label>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={copySells} onChange={(e) => setCopySells(e.target.checked)} className="h-4 w-4 accent-[#7c5cff]" />
        Mirror their sells proportionally
      </label>
      <p className="mt-2 text-xs text-muted">If your paper balance is short, the copy uses what is left; below $1 it is skipped and you get a notification.</p>
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={pending} onClick={save} className="flex-1 rounded-xl bg-accent py-2.5 font-semibold text-white disabled:opacity-50">
          {active ? "Save settings" : "Start copying"}
        </button>
        {active && (
          <button type="button" disabled={pending} onClick={stop} className="rounded-xl border border-line px-4 py-2.5 text-sm text-muted hover:border-down hover:text-down">
            Stop
          </button>
        )}
      </div>
      {msg && <p className="mt-2 text-center text-sm text-up">{msg}</p>}
    </div>
  );
}
