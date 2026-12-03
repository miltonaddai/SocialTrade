import { formatCompact, formatPct, formatPrice, formatQty, formatUsd } from "@socialtrade/core";
import { getTraderProfile } from "@socialtrade/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, TokenIcon } from "@/components/Avatar";
import { CopySettingsForm } from "@/components/CopySettingsForm";
import { Feed } from "@/components/Feed";
import { FollowButton } from "@/components/FollowButton";
import { PnlChart } from "@/components/PnlChart";
import { Card, cx, Empty, pnlColor, SectionTitle, Stat } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const STYLE_LABEL: Record<string, string> = {
  momentum: "Momentum",
  contrarian: "Contrarian",
  whale: "Whale",
  scalper: "Scalper",
  hodler: "Long-term",
  random: "Mixed",
};

export default async function TraderPage({ params, searchParams }: { params: Promise<{ handle: string }>; searchParams: Promise<{ copy?: string }> }) {
  const [{ handle }, { copy }] = await Promise.all([params, searchParams]);
  const user = await currentUser();
  const p = await getTraderProfile(user.id, decodeURIComponent(handle));
  if (!p) notFound();
  const t = p.trader;

  return (
    <div>
      <div className="relative -mx-4 h-24 bg-gradient-to-br from-accent/40 via-surface-2 to-bg" />
      <div className="relative z-10 -mt-10 flex items-end justify-between">
        <div className="rounded-full border-4 border-bg">
          <Avatar seed={t.avatarSeed} name={t.displayName} size={80} />
        </div>
        <FollowButton traderId={t.id} following={t.isFollowing} />
      </div>
      <h1 className="mt-2 text-xl font-bold">{t.displayName}</h1>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>@{t.handle}</span>
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs">{STYLE_LABEL[t.style] ?? t.style}</span>
        <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-xs text-amber-300">Simulated trader</span>
      </div>
      <p className="mt-2 text-sm">{t.bio}</p>
      <p className="mt-1 truncate font-mono text-xs text-muted" title="Fake demo wallet">
        {t.wallet}
      </p>
      <div className="mt-2 flex gap-4 text-sm">
        <span>
          <b>{formatCompact(t.followers)}</b> <span className="text-muted">followers</span>
        </span>
        <span>
          <b>{t.tradeCount}</b> <span className="text-muted">trades</span>
        </span>
      </div>

      <Card className="mt-4 p-4">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="All-time PnL" value={formatUsd(t.pnl, { sign: true, compact: true })} tone={pnlColor(t.pnl)} />
          <Stat label="24h" value={formatUsd(p.pnl24h, { sign: true, compact: true })} tone={pnlColor(p.pnl24h)} />
          <Stat label="7d" value={formatUsd(p.pnl7d, { sign: true, compact: true })} tone={pnlColor(p.pnl7d)} />
          <Stat label="Return" value={formatPct(t.pnlPct)} tone={pnlColor(t.pnlPct)} />
          <Stat label="Win rate" value={t.winRate === null ? "–" : `${t.winRate.toFixed(0)}%`} />
          <Stat label="Equity" value={formatUsd(t.equity, { compact: true })} />
        </div>
        <div className="mt-4">
          <PnlChart data={p.series} />
        </div>
      </Card>

      <div className="mt-4">
        <CopySettingsForm traderId={t.id} handle={t.handle} existing={p.copy} defaultOpen={copy === "1"} />
      </div>

      <SectionTitle>Holdings</SectionTitle>
      {p.holdings.length === 0 ? (
        <Empty>No open positions.</Empty>
      ) : (
        <Card className="divide-y divide-line/70">
          {p.holdings.map((h) => (
            <Link key={h.tokenId} href={`/tokens/${h.symbol}`} className="flex items-center gap-3 p-3 hover:bg-surface-2/50">
              <TokenIcon symbol={h.symbol} color={h.color} size={34} />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">${h.symbol}</div>
                <div className="text-xs text-muted">
                  {formatQty(h.quantity)} · avg {formatPrice(h.avgCost)}
                </div>
              </div>
              <div className="text-right">
                <div className="font-semibold tabular-nums">{formatUsd(h.value)}</div>
                <div className={cx("text-xs tabular-nums", pnlColor(h.unrealizedPnl))}>
                  {formatUsd(h.unrealizedPnl, { sign: true })} ({formatPct(h.unrealizedPnlPct)})
                </div>
              </div>
            </Link>
          ))}
        </Card>
      )}

      <SectionTitle>Trade history</SectionTitle>
      <div className="-mx-4">
        <Feed initial={p.trades} traderIds={[t.id]} tab="trader" pageSize={40} emptyText="No trades yet." />
      </div>
    </div>
  );
}
