"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";
import { BellIcon, HomeIcon, SearchIcon, TrophyIcon, WalletIcon } from "./Icons";
import { useLive } from "./LiveProvider";

const items = [
  { href: "/", label: "Home", Icon: HomeIcon },
  { href: "/leaderboard", label: "Leaders", Icon: TrophyIcon },
  { href: "/search", label: "Search", Icon: SearchIcon },
  { href: "/portfolio", label: "Portfolio", Icon: WalletIcon },
];

export function TopBar() {
  const { unread, connected } = useLive();
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4">
        <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
          <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
            <rect width="32" height="32" rx="9" fill="#7c5cff" />
            <path d="M7 21l6-6 4 4 8-9" stroke="white" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>SocialTrade</span>
        </Link>
        <span className="hidden whitespace-nowrap rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300 sm:inline">
          Demo / paper trading only
        </span>
        <div className="ml-auto flex items-center gap-3">
          <span
            title={connected ? "Live simulator connected" : "Connecting to simulator"}
            className={cx("h-2 w-2 rounded-full", connected ? "bg-up shadow-[0_0_8px] shadow-up" : "bg-muted")}
          />
          <Link href="/notifications" className="relative rounded-full p-1.5 text-muted hover:text-white" aria-label="Notifications">
            <BellIcon className="h-6 w-6" />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-down px-1 text-center text-[10px] font-bold leading-[18px] text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
        </div>
      </div>
      <div className="border-t border-amber-400/20 bg-amber-400/10 py-1 text-center text-[11px] leading-4 font-medium text-amber-300 sm:hidden">
        Demo / paper trading only · simulated market, no real money
      </div>
    </header>
  );
}

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-bg/90 backdrop-blur">
      <div className="mx-auto grid max-w-2xl grid-cols-4 pb-[env(safe-area-inset-bottom)]">
        {items.map(({ href, label, Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link key={href} href={href} className={cx("flex flex-col items-center gap-0.5 py-2.5 text-[11px]", active ? "text-white" : "text-muted")}>
              <Icon className={cx("h-6 w-6", active && "text-accent")} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
