import { formatCompact, formatPct, formatUsd, type LeaderboardRange } from "@socialtrade/core";
import { getLeaderboard } from "@socialtrade/db";
import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { FollowButton } from "@/components/FollowButton";
import { Card, cx, pnlColor, Tabs } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const RANGES: { key: LeaderboardRange; label: string }[] = [
  { key: "24h", label: "24h" },
  { key: "7d", label: "7 days" },
  { key: "all", label: "All-time" },
];

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: raw } = await searchParams;
  const range: LeaderboardRange = RANGES.some((r) => r.key === raw) ? (raw as LeaderboardRange) : "24h";
  const user = await currentUser();
  const rows = await getLeaderboard(user.id, range);

  return (
    <div>
      <h1 className="mb-3 text-xl font-bold">Leaderboard</h1>
      <Tabs items={RANGES.map((r) => ({ ...r, href: `/leaderboard?range=${r.key}` }))} active={range} />
      <p className="mt-2 px-1 text-xs text-muted">Ranked by simulated PnL (realized + unrealized) over the period.</p>
      <Card className="mt-3 divide-y divide-line/70">
        {rows.map((t, i) => (
          <div key={t.id} className="flex items-center gap-3 p-3" data-testid="leaderboard-row">
            <span className={cx("w-6 text-center text-sm font-bold", i < 3 ? "text-amber-300" : "text-muted")}>{i + 1}</span>
            <Link href={`/traders/${t.handle}`} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar seed={t.avatarSeed} name={t.displayName} size={40} />
              <div className="min-w-0">
                <div className="truncate font-semibold">{t.displayName}</div>
                <div className="truncate text-xs text-muted">@{t.handle}</div>
                <div className="flex items-center gap-1.5 truncate text-[11px] text-muted">
                  {t.copying && <span className="rounded bg-accent/20 px-1 text-[10px] font-semibold text-accent">COPYING</span>}
                  <span>{formatCompact(t.followers)} followers · win {t.winRate === null ? "–" : `${t.winRate.toFixed(0)}%`}</span>
                </div>
              </div>
            </Link>
            <div className="text-right">
              <div className={cx("font-semibold tabular-nums", pnlColor(t.rangePnl))}>{formatUsd(t.rangePnl, { sign: true, compact: true })}</div>
              <div className={cx("text-xs tabular-nums", pnlColor(t.rangePnlPct))}>{formatPct(t.rangePnlPct ?? 0)}</div>
            </div>
            <div className="hidden sm:block">
              <FollowButton traderId={t.id} following={t.isFollowing} size="sm" />
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}
