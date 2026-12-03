import type { TokenView } from "@socialtrade/db/queries";
import Link from "next/link";
import { TokenIcon } from "./Avatar";
import { LiveChange, LivePrice } from "./LivePrice";

export function TickerStrip({ tokens }: { tokens: TokenView[] }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {tokens.map((t) => (
        <Link
          key={t.id}
          href={`/tokens/${t.symbol}`}
          className="flex shrink-0 items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 hover:border-accent/50"
        >
          <TokenIcon symbol={t.symbol} color={t.color} size={28} />
          <div className="leading-tight">
            <div className="text-xs font-semibold">${t.symbol}</div>
            <div className="flex gap-1.5 text-[11px]">
              <LivePrice symbol={t.symbol} initial={t.lastPrice} className="text-white/90" />
              <LiveChange symbol={t.symbol} initial={t.lastPrice} reference={t.price24h} />
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
