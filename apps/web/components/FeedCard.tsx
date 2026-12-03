import type { FeedItem } from "@socialtrade/db/queries";
import { formatPct, formatPrice, formatQty, formatUsd } from "@socialtrade/core";
import Link from "next/link";
import { Avatar, TokenIcon } from "./Avatar";
import { CommentIcon, CopyIcon } from "./Icons";
import { LikeButton } from "./LikeButton";
import { TimeAgo } from "./TimeAgo";
import { cx, pnlColor, SideBadge } from "./ui";

export function FeedCard({ item, fresh }: { item: FeedItem; fresh?: boolean }) {
  const isSell = item.side === "sell";
  return (
    <article className={cx("border-b border-line/70 px-4 py-4", fresh && "slide-in bg-accent/[0.04]")}>
      <div className="flex gap-3">
        <Link href={`/traders/${item.handle}`} className="shrink-0">
          <Avatar seed={item.avatarSeed} name={item.displayName} size={44} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm">
            <Link href={`/traders/${item.handle}`} className="truncate font-semibold hover:underline">
              {item.displayName}
            </Link>
            <span className="truncate text-muted">@{item.handle}</span>
            <span className="text-muted">·</span>
            <span className="shrink-0 text-muted">
              <TimeAgo ts={item.createdAt} />
            </span>
          </div>

          <Link href={`/tokens/${item.symbol}`} className="mt-2 flex items-center gap-3 rounded-xl border border-line bg-surface-2/60 p-3 hover:border-accent/50">
            <TokenIcon symbol={item.symbol} color={item.color} size={38} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <SideBadge side={item.side} />
                <span className="font-semibold">${item.symbol}</span>
                <span className="truncate text-xs text-muted">{item.tokenName}</span>
              </div>
              <div className="mt-0.5 text-sm text-muted">
                {formatQty(item.quantity)} @ {formatPrice(item.price)}
              </div>
            </div>
            <div className="text-right">
              <div className="font-semibold tabular-nums">{formatUsd(item.notional, { compact: true })}</div>
              <div className={cx("text-xs font-medium tabular-nums", pnlColor(isSell ? (item.realizedPnl ?? 0) : item.pnlPct))}>
                {isSell && item.realizedPnl !== null
                  ? `${formatUsd(item.realizedPnl, { sign: true, compact: true })} (${formatPct(item.pnlPct)})`
                  : `${formatPct(item.pnlPct)} since`}
              </div>
            </div>
          </Link>

          <div className="mt-2 flex items-center gap-1 -ml-2">
            <LikeButton tradeId={item.id} liked={item.likedByMe} count={item.likeCount} />
            <Link href={`/trades/${item.id}`} className="flex items-center gap-1.5 rounded-full px-2 py-1 text-sm text-muted hover:bg-surface-2">
              <CommentIcon className="h-[18px] w-[18px]" />
              <span className="tabular-nums">{item.commentCount}</span>
            </Link>
            <Link
              href={`/traders/${item.handle}?copy=1#copy`}
              className="ml-auto flex items-center gap-1.5 rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-accent hover:bg-accent/25"
            >
              <CopyIcon className="h-4 w-4" /> Copy
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
