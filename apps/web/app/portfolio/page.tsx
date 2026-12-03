import { formatPct, formatPrice, formatQty, formatUsd } from "@socialtrade/core";
import { getPortfolio } from "@socialtrade/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, TokenIcon } from "@/components/Avatar";
import { TimeAgo } from "@/components/TimeAgo";
import { Card, cx, Empty, pnlColor, SectionTitle, SideBadge, Stat } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function PortfolioPage() {
  const user = await currentUser();
  const p = await getPortfolio(user.id);
  if (!p) notFound();
  const { summary: s } = p;

  return (
    <div>
      <div className="flex items-center gap-3">
        <Avatar seed={p.user.avatarSeed} name={p.user.displayName} size={44} />
        <div>
          <h1 className="text-xl font-bold">Paper portfolio</h1>
          <div className="text-sm text-muted">@{p.user.handle} · demo account</div>
        </div>
      </div>

      <Card className="mt-4 p-4">
        <div className="text-xs uppercase tracking-wide text-muted">Total equity</div>
        <div className="text-3xl font-bold tabular-nums" data-testid="equity">
          {formatUsd(s.equity)}
        </div>
        <div className={cx("text-sm font-medium tabular-nums", pnlColor(s.totalPnl))}>
          {formatUsd(s.totalPnl, { sign: true })} ({formatPct(s.totalPnlPct)}) all-time
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Paper balance" value={formatUsd(s.cash)} />
          <Stat label="Positions" value={formatUsd(s.marketValue)} />
          <Stat label="Unrealized" value={formatUsd(s.unrealizedPnl, { sign: true })} tone={pnlColor(s.unrealizedPnl)} />
          <Stat label="Realized" value={formatUsd(s.realizedPnl, { sign: true })} tone={pnlColor(s.realizedPnl)} />
        </div>
      </Card>

      <SectionTitle>Positions</SectionTitle>
      {p.holdings.length === 0 ? (
        <Empty>No open positions. Buy a token or copy a trader to get started.</Empty>
      ) : (
        <Card className="divide-y divide-line/70">
          {p.holdings.map((h) => (
            <Link key={h.tokenId} href={`/tokens/${h.symbol}`} className="flex items-center gap-3 p-3 hover:bg-surface-2/50">
              <TokenIcon symbol={h.symbol} color={h.color} size={36} />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">${h.symbol}</div>
                <div className="text-xs text-muted">
                  {formatQty(h.quantity)} · avg {formatPrice(h.avgCost)} · now {formatPrice(h.lastPrice)}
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

      <SectionTitle>Copy trading</SectionTitle>
      {p.copies.length === 0 ? (
        <Empty>You aren&apos;t copying anyone yet. Open a trader profile and tap “Copy”.</Empty>
      ) : (
        <Card className="divide-y divide-line/70">
          {p.copies.map((c) => (
            <Link key={c.id} href={`/traders/${c.handle}#copy`} className="flex items-center gap-3 p-3 hover:bg-surface-2/50">
              <Avatar seed={c.avatarSeed} name={c.displayName} size={36} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold">@{c.handle}</span>
                  <span className={cx("rounded px-1.5 text-[10px] font-semibold", c.enabled ? "bg-up/15 text-up" : "bg-surface-2 text-muted")}>
                    {c.enabled ? "ACTIVE" : "PAUSED"}
                  </span>
                </div>
                <div className="text-xs text-muted">
                  {c.mode === "fixed" ? `${formatUsd(c.fixedAmount)} per trade` : `${c.percent}% of their size`}
                  {c.maxPerTrade ? ` · max ${formatUsd(c.maxPerTrade)}` : ""} · {c.copySells ? "mirrors sells" : "buys only"}
                </div>
              </div>
              <div className="text-right text-xs">
                <div className="tabular-nums">{c.copiedTrades} copied</div>
                <div className={cx("tabular-nums", pnlColor(c.copiedRealized))}>{formatUsd(c.copiedRealized, { sign: true })} realized</div>
              </div>
            </Link>
          ))}
        </Card>
      )}

      <SectionTitle>History</SectionTitle>
      {p.history.length === 0 ? (
        <Empty>No trades yet.</Empty>
      ) : (
        <Card className="divide-y divide-line/70" >
          {p.history.map((t) => (
            <div key={t.id} className="flex items-center gap-3 p-3 text-sm" data-testid="history-row">
              <TokenIcon symbol={t.symbol} color={t.color} size={30} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <SideBadge side={t.side} />
                  <span className="font-semibold">${t.symbol}</span>
                  {t.source === "copy" && t.copiedHandle ? (
                    <Link href={`/trades/${t.copiedTradeId}`} className="truncate text-xs text-accent hover:underline">
                      copied @{t.copiedHandle}
                    </Link>
                  ) : (
                    <span className="text-xs text-muted">manual</span>
                  )}
                </div>
                <div className="text-xs text-muted">
                  {formatQty(t.quantity)} @ {formatPrice(t.price)} · <TimeAgo ts={t.createdAt} />
                </div>
              </div>
              <div className="text-right">
                <div className="tabular-nums">{formatUsd(t.notional)}</div>
                {t.realizedPnl !== null && <div className={cx("text-xs tabular-nums", pnlColor(t.realizedPnl))}>{formatUsd(t.realizedPnl, { sign: true })}</div>}
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
