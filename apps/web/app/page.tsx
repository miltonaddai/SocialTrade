import { getFeed, getFollowingIds, getTrendingTraderIds, listTokens, type FeedTab } from "@socialtrade/db";
import { Feed } from "@/components/Feed";
import { TickerStrip } from "@/components/TickerStrip";
import { Tabs } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const TABS: { key: FeedTab; label: string }[] = [
  { key: "foryou", label: "For you" },
  { key: "following", label: "Following" },
  { key: "all", label: "Everyone" },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: rawTab } = await searchParams;
  const tab: FeedTab = TABS.some((t) => t.key === rawTab) ? (rawTab as FeedTab) : "foryou";
  const user = await currentUser();
  const [tokens, following, trending] = await Promise.all([listTokens(), getFollowingIds(user.id), getTrendingTraderIds()]);
  const traderIds = tab === "all" ? null : tab === "following" ? following : [...new Set([...following, ...trending])];
  const feed = await getFeed({ userId: user.id, tab, traderIds: traderIds ?? undefined, limit: 30 });

  return (
    <div>
      <TickerStrip tokens={tokens} />
      <div className="sticky top-[81px] z-20 sm:top-14 -mx-4 mt-3 bg-bg/90 px-4 py-2 backdrop-blur">
        <Tabs items={TABS.map((t) => ({ ...t, href: t.key === "foryou" ? "/" : `/?tab=${t.key}` }))} active={tab} />
      </div>
      <div className="-mx-4">
        <Feed
          key={tab}
          initial={feed}
          traderIds={traderIds}
          tab={tab}
          emptyText={tab === "following" ? "You're not following anyone yet. Find traders on the leaderboard." : "No trades yet."}
        />
      </div>
    </div>
  );
}
