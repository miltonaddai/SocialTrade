import { getSimHealth } from "@socialtrade/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sim = await getSimHealth();
    const ageMs = sim.lastTick ? Date.now() - sim.lastTick : null;
    return NextResponse.json({ ok: true, simulatorStep: sim.step, lastTickAgeMs: ageMs, simulatorRunning: ageMs !== null && ageMs < 15_000 });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "db error" }, { status: 503 });
  }
}
