import Link from "next/link";
import type { ReactNode } from "react";

export function cx(...c: Array<string | false | null | undefined>): string {
  return c.filter(Boolean).join(" ");
}

export function pnlColor(v: number): string {
  return v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted";
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-2xl border border-line bg-surface", className)}>{children}</div>;
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-muted">{label}</div>
      <div className={cx("truncate text-base font-semibold", tone)}>{value}</div>
    </div>
  );
}

export function Tabs({ items, active }: { items: { href: string; label: string; key: string }[]; active: string }) {
  return (
    <div className="flex gap-1 rounded-xl bg-surface-2 p-1">
      {items.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          scroll={false}
          className={cx(
            "flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-medium transition",
            t.key === active ? "bg-accent text-white shadow" : "text-muted hover:text-white",
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {right}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">{children}</div>;
}

export function SideBadge({ side }: { side: "buy" | "sell" }) {
  return (
    <span
      className={cx(
        "rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase",
        side === "buy" ? "bg-up/15 text-up" : "bg-down/15 text-down",
      )}
    >
      {side}
    </span>
  );
}
