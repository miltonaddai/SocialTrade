import { getFeed, getLatestPrices, getMaxTraderTradeId, getUnreadCount } from "@socialtrade/db";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const POLL_MS = 1500;

/** Server-sent events: live prices, new trader trades, and unread notification count from the local simulator. */
export async function GET(req: Request) {
  const user = await currentUser();
  const url = new URL(req.url);
  let after = Number(url.searchParams.get("after")) || 0;
  if (!after) after = await getMaxTraderTradeId();
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`));
      };
      send("cursor", String(after));
      let lastUnread = -1;
      const poll = async () => {
        if (closed) return;
        try {
          const [prices, trades, unread] = await Promise.all([
            getLatestPrices(),
            getFeed({ userId: user.id, tab: "all", afterId: after, limit: 25 }),
            getUnreadCount(user.id),
          ]);
          send("prices", prices);
          if (trades.length > 0) {
            after = Math.max(after, ...trades.map((t) => t.id));
            send("trades", trades);
          }
          if (unread !== lastUnread) {
            lastUnread = unread;
            send("unread", String(unread));
          }
        } catch {
          send("error", "poll failed");
        }
        if (!closed) timer = setTimeout(poll, POLL_MS);
      };
      void poll();
    },
    cancel() {
      closed = true;
      if (timer) clearTimeout(timer);
    },
  });

  req.signal.addEventListener("abort", () => {
    closed = true;
    if (timer) clearTimeout(timer);
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
