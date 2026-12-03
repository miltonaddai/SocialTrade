import { getNotifications } from "@socialtrade/db";
import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { MarkRead } from "@/components/MarkRead";
import { TimeAgo } from "@/components/TimeAgo";
import { cx, Empty } from "@/components/ui";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const TYPE_STYLE: Record<string, { label: string; className: string }> = {
  trader_trade: { label: "Trade", className: "bg-surface-2 text-muted" },
  copy_executed: { label: "Copied", className: "bg-accent/20 text-accent" },
  copy_skipped: { label: "Skipped", className: "bg-amber-400/15 text-amber-300" },
  system: { label: "Info", className: "bg-surface-2 text-muted" },
};

export default async function NotificationsPage() {
  const user = await currentUser();
  const items = await getNotifications(user.id);
  return (
    <div>
      <MarkRead />
      <h1 className="mb-3 text-xl font-bold">Notifications</h1>
      {items.length === 0 && <Empty>Follow traders to get notified when they trade.</Empty>}
      <div className="-mx-4 divide-y divide-line/70">
        {items.map((n) => {
          const style = TYPE_STYLE[n.type] ?? TYPE_STYLE.system!;
          const href = n.type === "copy_executed" ? "/portfolio" : n.tradeId ? `/trades/${n.tradeId}` : n.handle ? `/traders/${n.handle}` : "/";
          return (
            <Link key={n.id} href={href} className={cx("flex gap-3 px-4 py-3 hover:bg-surface/60", !n.read && "bg-accent/[0.05]")}>
              {n.avatarSeed ? <Avatar seed={n.avatarSeed} name={n.handle ?? "?"} size={38} /> : <div className="h-[38px] w-[38px] rounded-full bg-surface-2" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase", style.className)}>{style.label}</span>
                  <span className="text-xs text-muted">
                    <TimeAgo ts={n.createdAt} />
                  </span>
                  {!n.read && <span className="ml-auto h-2 w-2 rounded-full bg-accent" />}
                </div>
                <div className="mt-0.5 text-sm font-medium">{n.title}</div>
                {n.body && <div className="text-sm text-muted">{n.body}</div>}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
