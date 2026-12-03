/** Display helpers shared by the web app and notifications. */

export function formatUsd(value: number, opts: { sign?: boolean; compact?: boolean } = {}): string {
  const abs = Math.abs(value);
  let body: string;
  if (opts.compact && abs >= 1000) {
    body = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(abs);
  } else {
    body = abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  const sign = value < 0 ? "-" : opts.sign && value > 0 ? "+" : "";
  return `${sign}$${body}`;
}

/** Token prices span many orders of magnitude, so keep ~4 significant digits. */
export function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return "$0";
  if (value >= 1000) return `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (value >= 1) return `$${value.toFixed(value >= 100 ? 2 : 3)}`;
  if (value === 0) return "$0";
  const digits = Math.min(10, Math.max(4, 3 - Math.floor(Math.log10(value))));
  return `$${value.toFixed(digits)}`;
}

export function formatPct(value: number, opts: { sign?: boolean } = { sign: true }): string {
  const sign = value < 0 ? "-" : opts.sign && value > 0 ? "+" : "";
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

export function formatQty(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(value);
  if (abs >= 1000) return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (abs >= 1) return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return value.toPrecision(3);
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function timeAgo(date: Date | string | number, now: number = Date.now()): string {
  const ms = now - new Date(date).getTime();
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "now";
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d`;
}
