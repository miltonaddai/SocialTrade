import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, one } from "../client";
import { runTick } from "../engine";
import { addComment, followTrader, paperTrade, saveCopySettings, stopCopying, toggleLike, unfollowTrader } from "../mutations";
import {
  getDemoUser,
  getFeed,
  getLeaderboard,
  getNotifications,
  getPortfolio,
  getTokenChart,
  getTokenPage,
  getTradeDetail,
  getTraderProfile,
  search,
} from "../queries";
import { seedDatabase } from "../seed";

/** Runs against a fresh, throwaway SQLite file seeded for this test run. */
const dir = mkdtempSync(join(tmpdir(), "socialtrade-test-"));

beforeAll(async () => {
  await closeDb();
  process.env.SOCIALTRADE_DB_PATH = join(dir, "test.db");
  seedDatabase(() => {});
}, 120_000);

afterAll(async () => {
  await closeDb();
  rmSync(dir, { recursive: true, force: true });
});

const count = (query: string, ...params: number[]) => one<{ n: number }>(query, ...params)?.n ?? 0;

describe("database integration", () => {
  it("serves the main read models", async () => {
    const user = (await getDemoUser())!;
    expect(user.handle).toBe("demo_you");
    const feed = await getFeed({ userId: user.id, tab: "foryou", limit: 10 });
    expect(feed.length).toBeGreaterThan(0);
    expect(typeof feed[0]!.likedByMe).toBe("boolean");
    for (const range of ["24h", "7d", "all"] as const) {
      const lb = await getLeaderboard(user.id, range);
      expect(lb.length).toBeGreaterThan(5);
      expect(lb[0]!.rangePnl).toBeGreaterThanOrEqual(lb.at(-1)!.rangePnl);
    }
    const profile = (await getTraderProfile(user.id, "MockWhale"))!;
    expect(profile.trader.wallet).toMatch(/^0xDEMO0+\d+$/);
    expect(profile.trader.copying).toBe(true);
    expect(profile.series.length).toBeGreaterThan(24);
    const token = (await getTokenPage(user.id, "DEMO"))!;
    expect(token.chart.length).toBeGreaterThan(50);
    expect((await getTokenChart(token.token.id, "7D")).length).toBeGreaterThan(100);
    const s = await search(user.id, "demo");
    expect(s.traders.length + s.tokens.length).toBeGreaterThan(0);
    expect((await getNotifications(user.id)).length).toBeGreaterThan(0);
    const p = (await getPortfolio(user.id))!;
    expect(p.history.some((h) => h.source === "copy")).toBe(true);
    expect(p.copies.every((c) => typeof c.enabled === "boolean")).toBe(true);
  });

  it("supports social and trading mutations", async () => {
    const user = (await getDemoUser())!;
    const [item] = await getFeed({ userId: user.id, tab: "all", limit: 1 });
    const before = item!.likeCount;
    const liked = await toggleLike(user.id, item!.id);
    expect(liked.count).toBe(item!.likedByMe ? before - 1 : before + 1);
    await toggleLike(user.id, item!.id);

    await addComment(user.id, item!.id, "Integration test comment (demo)");
    const detail = (await getTradeDetail(item!.id, user.id))!;
    expect(detail.comments.some((c) => c.isMe)).toBe(true);

    const buy = await paperTrade({ userId: user.id, symbol: "MOCK", side: "buy", amount: 25 });
    expect(buy.notional).toBeCloseTo(25);
    const sell = await paperTrade({ userId: user.id, symbol: "MOCK", side: "sell", quantity: buy.quantity });
    expect(sell.realizedPnl).not.toBeNull();
    await expect(paperTrade({ userId: user.id, symbol: "MOCK", side: "buy", amount: 1e12 })).rejects.toThrow(/Not enough/);
  });

  it("mirrors trader trades into copy settings", async () => {
    const user = (await getDemoUser())!;
    const lb = await getLeaderboard(user.id, "all");
    const target = lb.find((t) => !t.copying)!;
    await followTrader(user.id, target.id);
    await saveCopySettings(user.id, target.id, { enabled: true, mode: "fixed", fixedAmount: 5, maxPerTrade: 10, copySells: true });
    const copiesBefore = count(`select count(*) as n from trades where user_id = ? and source = 'copy'`, user.id);
    const since = Date.now();
    let traded = false;
    for (let i = 0; i < 40 && !traded; i++) {
      await runTick({ tickMs: 2000, activityBoost: 5000 });
      traded = count(`select count(*) as n from trades where trader_id = ? and created_at >= ?`, target.id, since) > 0;
    }
    expect(traded).toBe(true);
    const copiesAfter = count(`select count(*) as n from trades where user_id = ? and source = 'copy'`, user.id);
    const notes = count(`select count(*) as n from notifications where user_id = ? and trader_id = ? and created_at >= ?`, user.id, target.id, since);
    expect(copiesAfter + notes).toBeGreaterThan(copiesBefore);
    await stopCopying(user.id, target.id);
    await unfollowTrader(user.id, target.id);
  }, 60_000);
});
