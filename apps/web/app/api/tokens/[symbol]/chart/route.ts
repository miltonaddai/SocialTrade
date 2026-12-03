import { getTokenChart, listTokens, type ChartRange } from "@socialtrade/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const raw = new URL(req.url).searchParams.get("range");
  const range: ChartRange = raw === "1H" || raw === "7D" ? raw : "1D";
  const token = (await listTokens()).find((t) => t.symbol.toLowerCase() === symbol.toLowerCase());
  if (!token) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(await getTokenChart(token.id, range));
}
