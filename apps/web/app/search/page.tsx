import { formatCompact, formatUsd } from "@socialtrade/core";
import { getLeaderboard, listTokens, search } from "@socialtrade/db";
import Link from "next/link";
import { Avatar, TokenIcon } from "@/components/Avatar";
import { FollowButton } from "@/components/FollowButton";
import { SearchIcon } from "@/components/Icons";
import { LiveChange, LivePrice } from "@/components/LivePrice";
import { Card, cx, Empty, pnlColor, SectionTitle } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const query = q.trim().slice(0, 64);
  const user = await currentUser();
  const results = query
    ? await search(user.id, query)
    : { traders: (await getLeaderboard(user.id, "all", 8)), tokens: await listTokens() };

  return (
    <div>
      <form action="/search" className="relative">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
        <input
          name="q"
          defaultValue={query}
          placeholder="Search traders or tokens"
          autoComplete="off"
          className="w-full rounded-2xl border border-line bg-surface py-3 pl-10 pr-3 outline-none focus:border-accent"
        />
      </form>

      <SectionTitle>{query ? "Traders" : "Top traders"}</SectionTitle>
      {results.traders.length === 0 ? (
        <Empty>No traders match “{query}”.</Empty>
      ) : (
        <Card className="divide-y divide-line/70">
          {results.traders.map((t) => (
            <div key={t.id} className="flex items-center gap-3 p-3">
              <Link href={`/traders/${t.handle}`} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar seed={t.avatarSeed} name={t.displayName} size={40} />
                <div className="min-w-0">
                  <div className="truncate font-semibold">{t.displayName}</div>
                  <div className="truncate text-xs text-muted">
                    @{t.handle} · {formatCompact(t.followers)} followers
                  </div>
                </div>
              </Link>
              <span className={cx("text-sm tabular-nums", pnlColor(t.pnl))}>{formatUsd(t.pnl, { sign: true, compact: true })}</span>
              <FollowButton traderId={t.id} following={t.isFollowing} size="sm" />
            </div>
          ))}
        </Card>
      )}

      <SectionTitle>{query ? "Tokens" : "All tokens"}</SectionTitle>
      {results.tokens.length === 0 ? (
        <Empty>No tokens match “{query}”.</Empty>
      ) : (
        <Card className="divide-y divide-line/70">
          {results.tokens.map((t) => (
            <Link key={t.id} href={`/tokens/${t.symbol}`} className="flex items-center gap-3 p-3 hover:bg-surface-2/50">
              <TokenIcon symbol={t.symbol} color={t.color} size={36} />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">${t.symbol}</div>
                <div className="truncate text-xs text-muted">{t.name}</div>
              </div>
              <div className="text-right text-sm">
                <LivePrice symbol={t.symbol} initial={t.lastPrice} />
                <div className="text-xs">
                  <LiveChange symbol={t.symbol} initial={t.lastPrice} reference={t.price24h} />
                </div>
              </div>
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
