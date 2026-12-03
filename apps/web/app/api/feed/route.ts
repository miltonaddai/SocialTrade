import { getFeed, type FeedTab } from "@socialtrade/db";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await currentUser();
  const p = new URL(req.url).searchParams;
  const tab = (["foryou", "following", "all"].includes(p.get("tab") ?? "") ? p.get("tab") : "all") as FeedTab;
  const traders = p.get("traders");
  const items = await getFeed({
    userId: user.id,
    tab,
    beforeId: Number(p.get("before")) || undefined,
    traderIds: traders ? traders.split(",").map(Number).filter(Number.isFinite) : undefined,
    tokenId: Number(p.get("token")) || undefined,
    limit: 30,
  });
  return NextResponse.json(items);
}
