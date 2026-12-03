import { getTradeDetail } from "@socialtrade/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { CommentForm } from "@/components/CommentForm";
import { FeedCard } from "@/components/FeedCard";
import { BackIcon } from "@/components/Icons";
import { TimeAgo } from "@/components/TimeAgo";
import { Empty, SectionTitle } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function TradePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const detail = Number.isInteger(Number(id)) ? await getTradeDetail(Number(id), user.id) : null;
  if (!detail) notFound();
  return (
    <div>
      <Link href="/" className="mb-2 inline-flex items-center gap-1 text-sm text-muted hover:text-white">
        <BackIcon className="h-4 w-4" /> Feed
      </Link>
      <div className="-mx-4">
        <FeedCard item={detail.trade} />
      </div>
      <SectionTitle>Comments ({detail.comments.length})</SectionTitle>
      <CommentForm tradeId={detail.trade.id} />
      <div className="mt-4 space-y-4">
        {detail.comments.length === 0 && <Empty>No comments yet. Say something nice (it&apos;s all pretend).</Empty>}
        {detail.comments.map((c) => (
          <div key={c.id} className="flex gap-3">
            <Avatar seed={c.authorSeed} name={c.authorName} size={34} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-sm">
                <span className="font-semibold">{c.isMe ? "You" : c.authorName}</span>
                <span className="text-muted">@{c.authorHandle}</span>
                <span className="text-muted">·</span>
                <span className="text-muted">
                  <TimeAgo ts={c.createdAt} />
                </span>
              </div>
              <p className="mt-0.5 break-words text-sm">{c.body}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
