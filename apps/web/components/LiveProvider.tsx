"use client";
import type { FeedItem } from "@socialtrade/db/queries";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

interface LiveState {
  connected: boolean;
  prices: Record<string, number>;
  /** Newest-first trades received since the page loaded. */
  trades: FeedItem[];
  unread: number;
}

const LiveContext = createContext<LiveState>({ connected: false, prices: {}, trades: [], unread: 0 });

export function useLive() {
  return useContext(LiveContext);
}

/** One shared EventSource for live prices, trades and notification counts from the local simulator. */
export function LiveProvider({ children, initialUnread }: { children: ReactNode; initialUnread: number }) {
  const [state, setState] = useState<LiveState>({ connected: false, prices: {}, trades: [], unread: initialUnread });
  const lastId = useRef<number | null>(null);

  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      es = new EventSource(`/api/stream${lastId.current ? `?after=${lastId.current}` : ""}`);
      es.onopen = () => setState((s) => ({ ...s, connected: true }));
      es.onerror = () => {
        setState((s) => ({ ...s, connected: false }));
        es?.close();
        retry = setTimeout(connect, 3000);
      };
      es.addEventListener("prices", (e) => {
        const list = JSON.parse((e as MessageEvent).data) as { symbol: string; price: number }[];
        setState((s) => ({ ...s, prices: Object.fromEntries(list.map((p) => [p.symbol, p.price])) }));
      });
      es.addEventListener("trades", (e) => {
        const list = JSON.parse((e as MessageEvent).data) as FeedItem[];
        if (list.length === 0) return;
        lastId.current = Math.max(lastId.current ?? 0, ...list.map((t) => t.id));
        setState((s) => {
          const seen = new Set(s.trades.map((t) => t.id));
          return { ...s, trades: [...list.filter((t) => !seen.has(t.id)), ...s.trades].slice(0, 100) };
        });
      });
      es.addEventListener("cursor", (e) => {
        lastId.current = Math.max(lastId.current ?? 0, Number((e as MessageEvent).data));
      });
      es.addEventListener("unread", (e) => {
        setState((s) => ({ ...s, unread: Number((e as MessageEvent).data) }));
      });
    };
    connect();
    return () => {
      if (retry) clearTimeout(retry);
      es?.close();
    };
  }, []);

  return <LiveContext.Provider value={state}>{children}</LiveContext.Provider>;
}
