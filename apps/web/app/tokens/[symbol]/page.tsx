import { formatPct, formatPrice, formatQty, formatUsd } from "@socialtrade/core";
import { getTokenPage } from "@socialtrade/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, TokenIcon } from "@/components/Avatar";
import { Feed } from "@/components/Feed";
import { LiveChange, LivePrice } from "@/components/LivePrice";
import { PriceChart } from "@/components/PriceChart";
import { TradeTicket } from "@/components/TradeTicket";
import { Card, cx, Empty, pnlColor, SectionTitle, Stat } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function TokenPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const user = await currentUser();
  const data = await getTokenPage(user.id, decodeURIComponent(symbol));
  if (!data) notFound();
  const { token, stats24h, holders, chart, trades, cash, position } = data;

  return (
    <div>
      <div className="flex items-center gap-3">
        <TokenIcon symbol={token.symbol} color={token.color} size={48} />
        <div className="min-w-0">
          <h1 className="text-xl font-bold">${token.symbol}</h1>
          <div className="truncate text-sm text-muted">{token.name}</div>
        </div>
        <div className="ml-auto text-right">
          <LivePrice symbol={token.symbol} initial={token.lastPrice} className="text-2xl font-bold" />
          <div className="text-sm">
            <LiveChange symbol={token.symbol} initial={token.lastPrice} reference={token.price24h} /> <span className="text-muted">24h</span>
          </div>
        </div>
      </div>

      <Card className="mt-4 p-3">
        <PriceChart symbol={token.symbol} initial={chart} color={token.color} />
      </Card>

      <div className="mt-3 grid grid-cols-3 gap-3 px-1">
        <Stat label="24h high" value={formatPrice(stats24h.high ?? token.lastPrice)} />
        <Stat label="24h low" value={formatPrice(stats24h.low ?? token.lastPrice)} />
        <Stat label="24h volume" value={formatQty(stats24h.volume)} />
      </div>

      {position && position.quantity > 1e-9 && (
        <Card className="mt-4 p-4">
          <div className="text-xs uppercase tracking-wide text-muted">Your position</div>
          <div className="mt-2 grid grid-cols-3 gap-3">
            <Stat label="Quantity" value={formatQty(position.quantity)} />
            <Stat label="Avg cost" value={formatPrice(position.avgCost)} />
            <Stat
              label="Unrealized"
              value={`${formatUsd(position.unrealizedPnl, { sign: true })}`}
              tone={pnlColor(position.unrealizedPnl)}
            />
          </div>
        </Card>
      )}

      <div className="mt-4">
        <TradeTicket symbol={token.symbol} initialPrice={token.lastPrice} cash={cash} holding={position?.quantity ?? 0} />
      </div>

      <SectionTitle>About</SectionTitle>
      <Card className="p-4 text-sm">
        <p>{token.description}</p>
        <p className="mt-2 break-all font-mono text-xs text-muted" title="Fake demo address">
          {token.contractAddress}
        </p>
      </Card>

      <SectionTitle>Traders holding ${token.symbol}</SectionTitle>
      {holders.length === 0 ? (
        <Empty>No simulated traders hold this token right now.</Empty>
      ) : (
        <Card className="divide-y divide-line/70">
          {holders.map((h) => (
            <Link key={h.traderId} href={`/traders/${h.handle}`} className="flex items-center gap-3 p-3 hover:bg-surface-2/50">
              <Avatar seed={h.avatarSeed} name={h.displayName} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{h.displayName}</div>
                <div className="text-xs text-muted">@{h.handle}</div>
              </div>
              <div className="text-right">
                <div className="tabular-nums">{formatUsd(h.value, { compact: true })}</div>
                <div className={cx("text-xs tabular-nums", pnlColor(h.pnlPct))}>{formatPct(h.pnlPct)}</div>
              </div>
            </Link>
          ))}
        </Card>
      )}

      <SectionTitle>Recent trades</SectionTitle>
      <div className="-mx-4">
        <Feed initial={trades} traderIds={null} tab="all" tokenId={token.id} pageSize={15} emptyText="No trades on this token yet." />
      </div>
    </div>
  );
}
