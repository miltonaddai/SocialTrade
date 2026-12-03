import { summarizePortfolio, unrealizedPnl, unrealizedPnlPct, type CopyMode, type LeaderboardRange, type TradeSide } from "@socialtrade/core";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "./client";

/** Epoch milliseconds for a timestamptz expression (avoids driver-specific date parsing). */
const ms = (col: SQL) => sql`(extract(epoch from ${col}) * 1000)::float8`;

export interface UserView {
  id: number;
  handle: string;
  displayName: string;
  avatarSeed: string;
  cashBalance: number;
  startingBalance: number;
}

export interface TokenView {
  id: number;
  symbol: string;
  name: string;
  description: string;
  color: string;
  contractAddress: string;
  lastPrice: number;
  price24h: number | null;
  change24hPct: number;
}

export interface FeedItem {
  id: number;
  side: TradeSide;
  quantity: number;
  price: number;
  notional: number;
  realizedPnl: number | null;
  createdAt: number;
  traderId: number;
  handle: string;
  displayName: string;
  avatarSeed: string;
  tokenId: number;
  symbol: string;
  tokenName: string;
  color: string;
  lastPrice: number;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  /** Realized % for sells, % move since the fill for buys. */
  pnlPct: number;
}

export type FeedTab = "foryou" | "following" | "all";

export async function getDemoUser(): Promise<UserView | null> {
  const rows = await getDb().execute<UserView & Record<string, unknown>>(sql`
    select id, handle, display_name as "displayName", avatar_seed as "avatarSeed",
      cash_balance as "cashBalance", starting_balance as "startingBalance"
    from users where is_demo order by id limit 1`);
  return rows[0] ?? null;
}

export async function getUserById(id: number): Promise<UserView | null> {
  const rows = await getDb().execute<UserView & Record<string, unknown>>(sql`
    select id, handle, display_name as "displayName", avatar_seed as "avatarSeed",
      cash_balance as "cashBalance", starting_balance as "startingBalance"
    from users where id = ${id}`);
  return rows[0] ?? null;
}

const tokenSelect = sql`
  select k.id, k.symbol, k.name, k.description, k.color, k.contract_address as "contractAddress",
    k.last_price as "lastPrice",
    (select c.close from candles c where c.token_id = k.id and c.interval = '5m'
       and c.bucket_start <= now() - interval '24 hours' order by c.bucket_start desc limit 1) as "price24h"
  from tokens k`;

function withChange(rows: Omit<TokenView, "change24hPct">[]): TokenView[] {
  return rows.map((r) => ({ ...r, change24hPct: r.price24h ? (r.lastPrice / r.price24h - 1) * 100 : 0 }));
}

export async function listTokens(): Promise<TokenView[]> {
  const rows = await getDb().execute<Omit<TokenView, "change24hPct"> & Record<string, unknown>>(sql`${tokenSelect} order by k.id`);
  return withChange([...rows]);
}

export async function getLatestPrices(): Promise<{ id: number; symbol: string; price: number }[]> {
  const rows = await getDb().execute<{ id: number; symbol: string; price: number }>(
    sql`select id, symbol, last_price as price from tokens order by id`,
  );
  return [...rows];
}

function feedQuery(userId: number, where: SQL, limit: number) {
  return sql`
    select tr.id, tr.side, tr.quantity, tr.price, tr.notional, tr.realized_pnl as "realizedPnl",
      ${ms(sql`tr.created_at`)} as "createdAt",
      t.id as "traderId", t.handle, t.display_name as "displayName", t.avatar_seed as "avatarSeed",
      k.id as "tokenId", k.symbol, k.name as "tokenName", k.color, k.last_price as "lastPrice",
      (select count(*)::int from likes l where l.trade_id = tr.id) as "likeCount",
      (select count(*)::int from comments c where c.trade_id = tr.id) as "commentCount",
      exists(select 1 from likes l where l.trade_id = tr.id and l.user_id = ${userId}) as "likedByMe"
    from trades tr
    join traders t on t.id = tr.trader_id
    join tokens k on k.id = tr.token_id
    where tr.trader_id is not null and ${where}
    order by tr.id desc
    limit ${limit}`;
}

function toFeed(rows: Omit<FeedItem, "pnlPct">[]): FeedItem[] {
  return rows.map((r) => {
    const cost = r.realizedPnl !== null ? r.notional - r.realizedPnl : r.notional;
    const pnlPct =
      r.side === "sell" && r.realizedPnl !== null ? (cost > 0 ? (r.realizedPnl / cost) * 100 : 0) : (r.lastPrice / r.price - 1) * 100;
    return { ...r, pnlPct };
  });
}

/** Ids of traders shown in "For you": followed traders plus the most-engaged traders of the last day. */
export async function getTrendingTraderIds(limit = 5): Promise<number[]> {
  const rows = await getDb().execute<{ id: number }>(sql`
    select tr.trader_id as id from trades tr join likes l on l.trade_id = tr.id
    where tr.trader_id is not null and tr.created_at > now() - interval '24 hours'
    group by tr.trader_id order by count(*) desc limit ${limit}`);
  return rows.map((r) => r.id);
}

export async function getFollowingIds(userId: number): Promise<number[]> {
  const rows = await getDb().execute<{ id: number }>(sql`select trader_id as id from follows where user_id = ${userId}`);
  return rows.map((r) => r.id);
}

export async function getFeed(opts: {
  userId: number;
  tab: FeedTab;
  limit?: number;
  beforeId?: number;
  afterId?: number;
  traderIds?: number[];
  tokenId?: number;
}): Promise<FeedItem[]> {
  const conds: SQL[] = [sql`true`];
  if (opts.beforeId) conds.push(sql`tr.id < ${opts.beforeId}`);
  if (opts.afterId) conds.push(sql`tr.id > ${opts.afterId}`);
  if (opts.tokenId) conds.push(sql`tr.token_id = ${opts.tokenId}`);
  let ids = opts.traderIds;
  if (!ids && opts.tab !== "all") {
    const following = await getFollowingIds(opts.userId);
    ids = opts.tab === "following" ? following : [...new Set([...following, ...(await getTrendingTraderIds())])];
  }
  if (ids) {
    if (ids.length === 0) return [];
    conds.push(sql`tr.trader_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  }
  const rows = await getDb().execute<Omit<FeedItem, "pnlPct"> & Record<string, unknown>>(
    feedQuery(opts.userId, sql.join(conds, sql` and `), opts.limit ?? 30),
  );
  return toFeed([...rows]);
}

export interface CommentView {
  id: number;
  body: string;
  createdAt: number;
  authorHandle: string;
  authorName: string;
  authorSeed: string;
  isMe: boolean;
}

export async function getTradeDetail(tradeId: number, userId: number): Promise<{ trade: FeedItem; comments: CommentView[] } | null> {
  const [trade] = toFeed([...(await getDb().execute<Omit<FeedItem, "pnlPct"> & Record<string, unknown>>(feedQuery(userId, sql`tr.id = ${tradeId}`, 1)))]);
  if (!trade) return null;
  const rows = await getDb().execute<CommentView & Record<string, unknown>>(sql`
    select c.id, c.body, ${ms(sql`c.created_at`)} as "createdAt",
      coalesce(t.handle, u.handle) as "authorHandle", coalesce(t.display_name, u.display_name) as "authorName",
      coalesce(t.avatar_seed, u.avatar_seed) as "authorSeed", (c.user_id = ${userId}) is true as "isMe"
    from comments c left join traders t on t.id = c.trader_id left join users u on u.id = c.user_id
    where c.trade_id = ${tradeId} order by c.created_at asc, c.id asc`);
  return { trade, comments: [...rows] };
}

export interface TraderRow {
  id: number;
  handle: string;
  displayName: string;
  bio: string;
  avatarSeed: string;
  wallet: string;
  style: string;
  followers: number;
  isFollowing: boolean;
  equity: number;
  startingBalance: number;
  cash: number;
  pnl: number;
  pnlPct: number;
  rangePnl: number;
  rangePnlPct: number;
  winRate: number | null;
  tradeCount: number;
  copying: boolean;
}

const RANGE_INTERVAL: Record<Exclude<LeaderboardRange, "all">, string> = { "24h": "24 hours", "7d": "7 days" };

function traderStatsQuery(userId: number, range: LeaderboardRange, where: SQL) {
  const since = range === "all" ? null : sql.raw(`now() - interval '${RANGE_INTERVAL[range]}'`);
  return sql`
    with eq as (
      select t.id, t.cash_balance + coalesce(sum(p.quantity * k.last_price), 0) as equity
      from traders t left join positions p on p.trader_id = t.id left join tokens k on k.id = p.token_id
      group by t.id
    ),
    base as (
      ${
        since
          ? sql`select distinct on (trader_id) trader_id, pnl from trader_snapshots where ts <= ${since} order by trader_id, ts desc`
          : sql`select id as trader_id, 0::float8 as pnl from traders`
      }
    ),
    closed as (
      select trader_id, count(*) filter (where realized_pnl > 0)::float8 as wins,
        count(*) filter (where realized_pnl is not null)::float8 as closed, count(*)::int as n
      from trades where trader_id is not null ${since ? sql`and created_at > ${since}` : sql``}
      group by trader_id
    )
    select t.id, t.handle, t.display_name as "displayName", t.bio, t.avatar_seed as "avatarSeed", t.wallet, t.style,
      (t.base_followers + (select count(*) from follows f where f.trader_id = t.id))::int as followers,
      exists(select 1 from follows f where f.trader_id = t.id and f.user_id = ${userId}) as "isFollowing",
      exists(select 1 from copy_settings s where s.trader_id = t.id and s.user_id = ${userId} and s.enabled) as copying,
      eq.equity, t.starting_balance as "startingBalance", t.cash_balance as cash,
      eq.equity - t.starting_balance as pnl,
      (eq.equity - t.starting_balance) / nullif(t.starting_balance, 0) * 100 as "pnlPct",
      (eq.equity - t.starting_balance) - coalesce(base.pnl, 0) as "rangePnl",
      ((eq.equity - t.starting_balance) - coalesce(base.pnl, 0)) / nullif(t.starting_balance + coalesce(base.pnl, 0), 0) * 100 as "rangePnlPct",
      case when coalesce(closed.closed, 0) > 0 then closed.wins / closed.closed * 100 end as "winRate",
      coalesce(closed.n, 0) as "tradeCount"
    from traders t join eq on eq.id = t.id
    left join base on base.trader_id = t.id
    left join closed on closed.trader_id = t.id
    where ${where}`;
}

export async function getLeaderboard(userId: number, range: LeaderboardRange, limit = 50): Promise<TraderRow[]> {
  const rows = await getDb().execute<TraderRow & Record<string, unknown>>(
    sql`${traderStatsQuery(userId, range, sql`true`)} order by "rangePnl" desc limit ${limit}`,
  );
  return [...rows];
}

export async function getTraderStats(userId: number, handle: string, range: LeaderboardRange = "all"): Promise<TraderRow | null> {
  const rows = await getDb().execute<TraderRow & Record<string, unknown>>(traderStatsQuery(userId, range, sql`lower(t.handle) = lower(${handle})`));
  return rows[0] ?? null;
}

export interface HoldingView {
  tokenId: number;
  symbol: string;
  name: string;
  color: string;
  quantity: number;
  avgCost: number;
  lastPrice: number;
  value: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  realizedPnl: number;
}

async function holdingsFor(owner: SQL): Promise<HoldingView[]> {
  const rows = await getDb().execute<{
    tokenId: number;
    symbol: string;
    name: string;
    color: string;
    quantity: number;
    avgCost: number;
    lastPrice: number;
    realizedPnl: number;
  }>(sql`
    select p.token_id as "tokenId", k.symbol, k.name, k.color, p.quantity, p.avg_cost as "avgCost",
      k.last_price as "lastPrice", p.realized_pnl as "realizedPnl"
    from positions p join tokens k on k.id = p.token_id where ${owner}`);
  return rows
    .map((r) => ({
      ...r,
      value: r.quantity * r.lastPrice,
      unrealizedPnl: unrealizedPnl(r, r.lastPrice),
      unrealizedPnlPct: unrealizedPnlPct(r, r.lastPrice),
    }))
    .sort((a, b) => b.value - a.value);
}

export interface CopySettingsView {
  id: number;
  traderId: number;
  enabled: boolean;
  mode: CopyMode;
  fixedAmount: number;
  percent: number;
  maxPerTrade: number | null;
  copySells: boolean;
}

export async function getCopySettings(userId: number, traderId: number): Promise<CopySettingsView | null> {
  const rows = await getDb().execute<CopySettingsView & Record<string, unknown>>(sql`
    select id, trader_id as "traderId", enabled, mode, fixed_amount as "fixedAmount", percent,
      max_per_trade as "maxPerTrade", copy_sells as "copySells"
    from copy_settings where user_id = ${userId} and trader_id = ${traderId}`);
  return rows[0] ?? null;
}

export interface PnlPoint {
  ts: number;
  pnl: number;
  equity: number;
}

export async function getTraderPnlSeries(traderId: number, days = 7): Promise<PnlPoint[]> {
  const rows = await getDb().execute<PnlPoint & Record<string, unknown>>(sql`
    select ${ms(sql`date_trunc('hour', ts)`)} as ts, (array_agg(pnl order by ts desc))[1] as pnl,
      (array_agg(equity order by ts desc))[1] as equity
    from trader_snapshots where trader_id = ${traderId} and ts > now() - make_interval(days => ${days})
    group by date_trunc('hour', ts) order by 1`);
  return [...rows];
}

export async function getTraderProfile(userId: number, handle: string) {
  const stats = await getTraderStats(userId, handle, "all");
  if (!stats) return null;
  const [day, week, holdings, trades, series, copy] = await Promise.all([
    getTraderStats(userId, handle, "24h"),
    getTraderStats(userId, handle, "7d"),
    holdingsFor(sql`p.trader_id = ${stats.id} and p.quantity > 1e-9`),
    getFeed({ userId, tab: "all", traderIds: [stats.id], limit: 40 }),
    getTraderPnlSeries(stats.id),
    getCopySettings(userId, stats.id),
  ]);
  const live = { ts: Date.now(), pnl: stats.pnl, equity: stats.equity };
  return {
    trader: stats,
    pnl24h: day?.rangePnl ?? 0,
    pnl7d: week?.rangePnl ?? 0,
    holdings,
    trades,
    series: [...series, live],
    copy,
  };
}

export interface CandlePoint {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type ChartRange = "1H" | "1D" | "7D";

export async function getTokenChart(tokenId: number, range: ChartRange): Promise<CandlePoint[]> {
  const db = getDb();
  if (range === "1H") {
    // Minute candles built from raw ticks.
    const rows = await db.execute<CandlePoint & Record<string, unknown>>(sql`
      select ${ms(sql`date_trunc('minute', ts)`)} as ts,
        (array_agg(price order by ts asc))[1] as open, max(price) as high, min(price) as low,
        (array_agg(price order by ts desc))[1] as close, sum(volume) as volume
      from price_ticks where token_id = ${tokenId} and ts > now() - interval '1 hour'
      group by date_trunc('minute', ts) order by 1`);
    if (rows.length >= 6) return [...rows];
  }
  const interval = range === "7D" ? "1h" : "5m";
  const since = range === "7D" ? sql`now() - interval '7 days'` : range === "1D" ? sql`now() - interval '24 hours'` : sql`now() - interval '1 hour'`;
  const rows = await db.execute<CandlePoint & Record<string, unknown>>(sql`
    select ${ms(sql`bucket_start`)} as ts, open, high, low, close, volume from candles
    where token_id = ${tokenId} and interval = ${interval} and bucket_start > ${since} order by bucket_start`);
  return [...rows];
}

export async function getTokenPage(userId: number, symbol: string) {
  const rows = await getDb().execute<Omit<TokenView, "change24hPct"> & Record<string, unknown>>(
    sql`${tokenSelect} where lower(k.symbol) = lower(${symbol})`,
  );
  const [token] = withChange([...rows]);
  if (!token) return null;
  const [stats] = await getDb().execute<{ high: number; low: number; volume: number }>(sql`
    select max(high) as high, min(low) as low, coalesce(sum(volume), 0) as volume from candles
    where token_id = ${token.id} and interval = '5m' and bucket_start > now() - interval '24 hours'`);
  const holders = await getDb().execute<{
    traderId: number;
    handle: string;
    displayName: string;
    avatarSeed: string;
    quantity: number;
    avgCost: number;
  }>(sql`
    select t.id as "traderId", t.handle, t.display_name as "displayName", t.avatar_seed as "avatarSeed", p.quantity, p.avg_cost as "avgCost"
    from positions p join traders t on t.id = p.trader_id
    where p.token_id = ${token.id} and p.quantity > 1e-9 order by p.quantity desc limit 12`);
  const [chart, trades, user, position] = await Promise.all([
    getTokenChart(token.id, "1D"),
    getFeed({ userId, tab: "all", tokenId: token.id, limit: 15 }),
    getUserById(userId),
    holdingsFor(sql`p.user_id = ${userId} and p.token_id = ${token.id}`),
  ]);
  return {
    token,
    stats24h: stats ?? { high: token.lastPrice, low: token.lastPrice, volume: 0 },
    holders: holders.map((h) => ({
      ...h,
      value: h.quantity * token.lastPrice,
      pnlPct: h.avgCost > 0 ? (token.lastPrice / h.avgCost - 1) * 100 : 0,
    })),
    chart,
    trades,
    cash: user?.cashBalance ?? 0,
    position: position[0] ?? null,
  };
}

export async function search(userId: number, q: string) {
  const term = `%${q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const [traderRows, tokenRows] = await Promise.all([
    getDb().execute<TraderRow & Record<string, unknown>>(
      sql`${traderStatsQuery(userId, "all", sql`(t.handle ilike ${term} or t.display_name ilike ${term})`)} order by followers desc limit 20`,
    ),
    getDb().execute<Omit<TokenView, "change24hPct"> & Record<string, unknown>>(
      sql`${tokenSelect} where k.symbol ilike ${term} or k.name ilike ${term} order by k.symbol limit 20`,
    ),
  ]);
  return { traders: [...traderRows], tokens: withChange([...tokenRows]) };
}

export interface NotificationView {
  id: number;
  type: "trader_trade" | "copy_executed" | "copy_skipped" | "system";
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  tradeId: number | null;
  handle: string | null;
  avatarSeed: string | null;
}

export async function getNotifications(userId: number, limit = 60): Promise<NotificationView[]> {
  const rows = await getDb().execute<NotificationView & Record<string, unknown>>(sql`
    select n.id, n.type, n.title, n.body, ${ms(sql`n.created_at`)} as "createdAt", (n.read_at is not null) as read,
      n.trade_id as "tradeId", t.handle, t.avatar_seed as "avatarSeed"
    from notifications n left join traders t on t.id = n.trader_id
    where n.user_id = ${userId} order by n.created_at desc, n.id desc limit ${limit}`);
  return [...rows];
}

export async function getUnreadCount(userId: number): Promise<number> {
  const [row] = await getDb().execute<{ n: number }>(
    sql`select count(*)::int as n from notifications where user_id = ${userId} and read_at is null`,
  );
  return row?.n ?? 0;
}

export interface UserTradeView {
  id: number;
  side: TradeSide;
  source: "manual" | "copy" | "sim";
  symbol: string;
  color: string;
  quantity: number;
  price: number;
  notional: number;
  realizedPnl: number | null;
  createdAt: number;
  copiedHandle: string | null;
  copiedTradeId: number | null;
}

export async function getPortfolio(userId: number) {
  const user = await getUserById(userId);
  if (!user) return null;
  const [holdings, history, copies] = await Promise.all([
    holdingsFor(sql`p.user_id = ${userId}`),
    getDb().execute<UserTradeView & Record<string, unknown>>(sql`
      select tr.id, tr.side, tr.source, k.symbol, k.color, tr.quantity, tr.price, tr.notional, tr.realized_pnl as "realizedPnl",
        ${ms(sql`tr.created_at`)} as "createdAt", st.handle as "copiedHandle", tr.copied_from_trade_id as "copiedTradeId"
      from trades tr join tokens k on k.id = tr.token_id
      left join trades src on src.id = tr.copied_from_trade_id
      left join traders st on st.id = src.trader_id
      where tr.user_id = ${userId} order by tr.created_at desc, tr.id desc limit 100`),
    getDb().execute<
      CopySettingsView & {
        handle: string;
        displayName: string;
        avatarSeed: string;
        copiedTrades: number;
        copiedRealized: number;
      } & Record<string, unknown>
    >(sql`
      select s.id, s.trader_id as "traderId", s.enabled, s.mode, s.fixed_amount as "fixedAmount", s.percent,
        s.max_per_trade as "maxPerTrade", s.copy_sells as "copySells",
        t.handle, t.display_name as "displayName", t.avatar_seed as "avatarSeed",
        (select count(*)::int from trades x where x.copy_settings_id = s.id) as "copiedTrades",
        (select coalesce(sum(x.realized_pnl), 0) from trades x where x.copy_settings_id = s.id) as "copiedRealized"
      from copy_settings s join traders t on t.id = s.trader_id where s.user_id = ${userId} order by s.created_at`),
  ]);
  const summary = summarizePortfolio(
    user.cashBalance,
    user.startingBalance,
    holdings,
    new Map(holdings.map((h) => [h.tokenId, h.lastPrice])),
  );
  return {
    user,
    summary,
    holdings: holdings.filter((h) => h.quantity > 1e-9),
    history: [...history],
    copies: [...copies],
  };
}

export async function getMaxTraderTradeId(): Promise<number> {
  const [row] = await getDb().execute<{ id: number | null }>(sql`select max(id) as id from trades where trader_id is not null`);
  return row?.id ?? 0;
}

export async function getSimHealth(): Promise<{ step: number | null; lastTick: number | null }> {
  const [row] = await getDb().execute<{ step: number; lastTick: number }>(
    sql`select step, ${ms(sql`updated_at`)} as "lastTick" from sim_state where id = 1`,
  );
  return { step: row?.step ?? null, lastTick: row?.lastTick ?? null };
}
