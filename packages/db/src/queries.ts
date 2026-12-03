import { summarizePortfolio, unrealizedPnl, unrealizedPnlPct, type CopyMode, type LeaderboardRange, type TradeSide } from "@socialtrade/core";
import { all, one, type Param } from "./client";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** SQLite returns booleans as 0/1; convert the named columns. */
function bools<T, K extends keyof T>(rows: T[], keys: K[]): T[] {
  for (const r of rows) for (const k of keys) (r as Record<K, unknown>)[k] = Boolean(r[k]);
  return rows;
}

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

const userSelect = `
  select id, handle, display_name as displayName, avatar_seed as avatarSeed,
    cash_balance as cashBalance, starting_balance as startingBalance
  from users`;

export async function getDemoUser(): Promise<UserView | null> {
  return one<UserView>(`${userSelect} where is_demo = 1 order by id limit 1`) ?? null;
}

export async function getUserById(id: number): Promise<UserView | null> {
  return one<UserView>(`${userSelect} where id = ?`, id) ?? null;
}

/** Token rows plus the 5m close from 24h ago. Takes the "24h ago" timestamp as its first parameter. */
const tokenSelect = `
  select k.id, k.symbol, k.name, k.description, k.color, k.contract_address as contractAddress,
    k.last_price as lastPrice,
    (select c.close from candles c where c.token_id = k.id and c.interval = '5m'
       and c.bucket_start <= ? order by c.bucket_start desc limit 1) as price24h
  from tokens k`;

type TokenRow = Omit<TokenView, "change24hPct">;

function withChange(rows: TokenRow[]): TokenView[] {
  return rows.map((r) => ({ ...r, change24hPct: r.price24h ? (r.lastPrice / r.price24h - 1) * 100 : 0 }));
}

export async function listTokens(): Promise<TokenView[]> {
  return withChange(all<TokenRow>(`${tokenSelect} order by k.id`, Date.now() - DAY));
}

export async function getLatestPrices(): Promise<{ id: number; symbol: string; price: number }[]> {
  return all(`select id, symbol, last_price as price from tokens order by id`);
}

type FeedRow = Omit<FeedItem, "pnlPct">;

function feedRows(userId: number, where: string, params: Param[], limit: number): FeedItem[] {
  const rows = all<FeedRow>(
    `select tr.id, tr.side, tr.quantity, tr.price, tr.notional, tr.realized_pnl as realizedPnl, tr.created_at as createdAt,
      t.id as traderId, t.handle, t.display_name as displayName, t.avatar_seed as avatarSeed,
      k.id as tokenId, k.symbol, k.name as tokenName, k.color, k.last_price as lastPrice,
      (select count(*) from likes l where l.trade_id = tr.id) as likeCount,
      (select count(*) from comments c where c.trade_id = tr.id) as commentCount,
      exists(select 1 from likes l where l.trade_id = tr.id and l.user_id = ?) as likedByMe
    from trades tr
    join traders t on t.id = tr.trader_id
    join tokens k on k.id = tr.token_id
    where tr.trader_id is not null and ${where}
    order by tr.id desc
    limit ?`,
    userId,
    ...params,
    limit,
  );
  return bools(rows, ["likedByMe"]).map((r) => {
    const cost = r.realizedPnl !== null ? r.notional - r.realizedPnl : r.notional;
    const pnlPct =
      r.side === "sell" && r.realizedPnl !== null ? (cost > 0 ? (r.realizedPnl / cost) * 100 : 0) : (r.lastPrice / r.price - 1) * 100;
    return { ...r, pnlPct };
  });
}

/** Ids of traders shown in "For you": followed traders plus the most-engaged traders of the last day. */
export async function getTrendingTraderIds(limit = 5): Promise<number[]> {
  const rows = all<{ id: number }>(
    `select tr.trader_id as id from trades tr join likes l on l.trade_id = tr.id
     where tr.trader_id is not null and tr.created_at > ?
     group by tr.trader_id order by count(*) desc limit ?`,
    Date.now() - DAY,
    limit,
  );
  return rows.map((r) => r.id);
}

export async function getFollowingIds(userId: number): Promise<number[]> {
  return all<{ id: number }>(`select trader_id as id from follows where user_id = ?`, userId).map((r) => r.id);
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
  const conds = ["1"];
  const params: Param[] = [];
  const add = (cond: string, value: Param) => {
    conds.push(cond);
    params.push(value);
  };
  if (opts.beforeId) add("tr.id < ?", opts.beforeId);
  if (opts.afterId) add("tr.id > ?", opts.afterId);
  if (opts.tokenId) add("tr.token_id = ?", opts.tokenId);
  let ids = opts.traderIds;
  if (!ids && opts.tab !== "all") {
    const following = await getFollowingIds(opts.userId);
    ids = opts.tab === "following" ? following : [...new Set([...following, ...(await getTrendingTraderIds())])];
  }
  if (ids) {
    if (ids.length === 0) return [];
    conds.push("tr.trader_id in (select value from json_each(?))");
    params.push(JSON.stringify(ids));
  }
  return feedRows(opts.userId, conds.join(" and "), params, opts.limit ?? 30);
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
  const [trade] = feedRows(userId, "tr.id = ?", [tradeId], 1);
  if (!trade) return null;
  const comments = all<CommentView>(
    `select c.id, c.body, c.created_at as createdAt,
      coalesce(t.handle, u.handle) as authorHandle, coalesce(t.display_name, u.display_name) as authorName,
      coalesce(t.avatar_seed, u.avatar_seed) as authorSeed, coalesce(c.user_id = ?, 0) as isMe
    from comments c left join traders t on t.id = c.trader_id left join users u on u.id = c.user_id
    where c.trade_id = ? order by c.created_at asc, c.id asc`,
    userId,
    tradeId,
  );
  return { trade, comments: bools(comments, ["isMe"]) };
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

const RANGE_MS: Record<Exclude<LeaderboardRange, "all">, number> = { "24h": DAY, "7d": 7 * DAY };

/** Trader stats for a range; `where`/`whereParams` filter traders (alias `t`), `tail` adds ordering/limits. */
function traderStats(userId: number, range: LeaderboardRange, where: string, whereParams: Param[], tail = "", tailParams: Param[] = []): TraderRow[] {
  const since = range === "all" ? null : Date.now() - RANGE_MS[range];
  const rows = all<TraderRow>(
    `with eq as (
      select t.id, t.cash_balance + coalesce(sum(p.quantity * k.last_price), 0) as equity
      from traders t left join positions p on p.trader_id = t.id left join tokens k on k.id = p.token_id
      group by t.id
    ),
    base as (
      select t.id as trader_id,
        case when ? is null then 0.0
          else (select s.pnl from trader_snapshots s where s.trader_id = t.id and s.ts <= ? order by s.ts desc limit 1) end as pnl
      from traders t
    ),
    closed as (
      select trader_id, cast(sum(realized_pnl > 0) as real) as wins, cast(count(realized_pnl) as real) as closed, count(*) as n
      from trades where trader_id is not null and (? is null or created_at > ?)
      group by trader_id
    ),
    stats as (
      select t.id, t.handle, t.display_name as displayName, t.bio, t.avatar_seed as avatarSeed, t.wallet, t.style,
        t.base_followers + (select count(*) from follows f where f.trader_id = t.id) as followers,
        exists(select 1 from follows f where f.trader_id = t.id and f.user_id = ?) as isFollowing,
        exists(select 1 from copy_settings s where s.trader_id = t.id and s.user_id = ? and s.enabled = 1) as copying,
        eq.equity, t.starting_balance as startingBalance, t.cash_balance as cash,
        eq.equity - t.starting_balance as pnl,
        (eq.equity - t.starting_balance) / nullif(t.starting_balance, 0) * 100 as pnlPct,
        (eq.equity - t.starting_balance) - coalesce(base.pnl, 0) as rangePnl,
        ((eq.equity - t.starting_balance) - coalesce(base.pnl, 0)) / nullif(t.starting_balance + coalesce(base.pnl, 0), 0) * 100 as rangePnlPct,
        case when coalesce(closed.closed, 0) > 0 then closed.wins / closed.closed * 100 end as winRate,
        coalesce(closed.n, 0) as tradeCount
      from traders t join eq on eq.id = t.id
      left join base on base.trader_id = t.id
      left join closed on closed.trader_id = t.id
      where ${where}
    )
    select * from stats ${tail}`,
    since,
    since,
    since,
    since,
    userId,
    userId,
    ...whereParams,
    ...tailParams,
  );
  return bools(rows, ["isFollowing", "copying"]);
}

export async function getLeaderboard(userId: number, range: LeaderboardRange, limit = 50): Promise<TraderRow[]> {
  return traderStats(userId, range, "1", [], "order by rangePnl desc limit ?", [limit]);
}

export async function getTraderStats(userId: number, handle: string, range: LeaderboardRange = "all"): Promise<TraderRow | null> {
  return traderStats(userId, range, "lower(t.handle) = lower(?)", [handle])[0] ?? null;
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

function holdingsFor(where: string, ...params: Param[]): HoldingView[] {
  const rows = all<{
    tokenId: number;
    symbol: string;
    name: string;
    color: string;
    quantity: number;
    avgCost: number;
    lastPrice: number;
    realizedPnl: number;
  }>(
    `select p.token_id as tokenId, k.symbol, k.name, k.color, p.quantity, p.avg_cost as avgCost,
      k.last_price as lastPrice, p.realized_pnl as realizedPnl
    from positions p join tokens k on k.id = p.token_id where ${where}`,
    ...params,
  );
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

const copySettingsCols = `s.id, s.trader_id as traderId, s.enabled, s.mode, s.fixed_amount as fixedAmount, s.percent,
  s.max_per_trade as maxPerTrade, s.copy_sells as copySells`;

export async function getCopySettings(userId: number, traderId: number): Promise<CopySettingsView | null> {
  const rows = all<CopySettingsView>(`select ${copySettingsCols} from copy_settings s where s.user_id = ? and s.trader_id = ?`, userId, traderId);
  return bools(rows, ["enabled", "copySells"])[0] ?? null;
}

export interface PnlPoint {
  ts: number;
  pnl: number;
  equity: number;
}

/** Hourly PnL series: the last snapshot of each hour. */
export async function getTraderPnlSeries(traderId: number, days = 7): Promise<PnlPoint[]> {
  // SQLite returns the bare columns (pnl, equity) from the row holding max(ts).
  const rows = all<{ hour: number; pnl: number; equity: number; latest: number }>(
    `select ts / ${HOUR} as hour, pnl, equity, max(ts) as latest
     from trader_snapshots where trader_id = ? and ts > ?
     group by ts / ${HOUR} order by hour`,
    traderId,
    Date.now() - days * DAY,
  );
  return rows.map((r) => ({ ts: r.hour * HOUR, pnl: r.pnl, equity: r.equity }));
}

export async function getTraderProfile(userId: number, handle: string) {
  const stats = await getTraderStats(userId, handle, "all");
  if (!stats) return null;
  const [day, week, trades, series, copy] = await Promise.all([
    getTraderStats(userId, handle, "24h"),
    getTraderStats(userId, handle, "7d"),
    getFeed({ userId, tab: "all", traderIds: [stats.id], limit: 40 }),
    getTraderPnlSeries(stats.id),
    getCopySettings(userId, stats.id),
  ]);
  const holdings = holdingsFor("p.trader_id = ? and p.quantity > 1e-9", stats.id);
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
  const now = Date.now();
  if (range === "1H") {
    // Minute candles built from raw ticks.
    const rows = all<CandlePoint>(
      `with g as (
        select ts / 60000 as minute, min(ts) as first, max(ts) as last, max(price) as high, min(price) as low, sum(volume) as volume
        from price_ticks where token_id = ? and ts > ? group by ts / 60000
      )
      select g.minute * 60000 as ts,
        (select p.price from price_ticks p where p.token_id = ? and p.ts = g.first limit 1) as open,
        g.high, g.low,
        (select p.price from price_ticks p where p.token_id = ? and p.ts = g.last limit 1) as close,
        g.volume
      from g order by g.minute`,
      tokenId,
      now - HOUR,
      tokenId,
      tokenId,
    );
    if (rows.length >= 6) return rows;
  }
  const interval = range === "7D" ? "1h" : "5m";
  const since = now - (range === "7D" ? 7 * DAY : range === "1D" ? DAY : HOUR);
  return all<CandlePoint>(
    `select bucket_start as ts, open, high, low, close, volume from candles
     where token_id = ? and interval = ? and bucket_start > ? order by bucket_start`,
    tokenId,
    interval,
    since,
  );
}

export async function getTokenPage(userId: number, symbol: string) {
  const now = Date.now();
  const [token] = withChange(all<TokenRow>(`${tokenSelect} where lower(k.symbol) = lower(?)`, now - DAY, symbol));
  if (!token) return null;
  const stats = one<{ high: number | null; low: number | null; volume: number }>(
    `select max(high) as high, min(low) as low, coalesce(sum(volume), 0) as volume from candles
     where token_id = ? and interval = '5m' and bucket_start > ?`,
    token.id,
    now - DAY,
  );
  const holders = all<{
    traderId: number;
    handle: string;
    displayName: string;
    avatarSeed: string;
    quantity: number;
    avgCost: number;
  }>(
    `select t.id as traderId, t.handle, t.display_name as displayName, t.avatar_seed as avatarSeed, p.quantity, p.avg_cost as avgCost
     from positions p join traders t on t.id = p.trader_id
     where p.token_id = ? and p.quantity > 1e-9 order by p.quantity desc limit 12`,
    token.id,
  );
  const [chart, trades, user] = await Promise.all([
    getTokenChart(token.id, "1D"),
    getFeed({ userId, tab: "all", tokenId: token.id, limit: 15 }),
    getUserById(userId),
  ]);
  const position = holdingsFor("p.user_id = ? and p.token_id = ?", userId, token.id);
  return {
    token,
    stats24h:
      stats && stats.high !== null && stats.low !== null
        ? { high: stats.high, low: stats.low, volume: stats.volume }
        : { high: token.lastPrice, low: token.lastPrice, volume: 0 },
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
  // LIKE is case-insensitive for ASCII in SQLite.
  const traders = traderStats(
    userId,
    "all",
    `(t.handle like ? escape '\\' or t.display_name like ? escape '\\')`,
    [term, term],
    "order by followers desc limit 20",
  );
  const tokens = withChange(
    all<TokenRow>(
      `${tokenSelect} where k.symbol like ? escape '\\' or k.name like ? escape '\\' order by k.symbol limit 20`,
      Date.now() - DAY,
      term,
      term,
    ),
  );
  return { traders, tokens };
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
  const rows = all<NotificationView>(
    `select n.id, n.type, n.title, n.body, n.created_at as createdAt, (n.read_at is not null) as read,
      n.trade_id as tradeId, t.handle, t.avatar_seed as avatarSeed
    from notifications n left join traders t on t.id = n.trader_id
    where n.user_id = ? order by n.created_at desc, n.id desc limit ?`,
    userId,
    limit,
  );
  return bools(rows, ["read"]);
}

export async function getUnreadCount(userId: number): Promise<number> {
  return one<{ n: number }>(`select count(*) as n from notifications where user_id = ? and read_at is null`, userId)?.n ?? 0;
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
  const holdings = holdingsFor("p.user_id = ?", userId);
  const history = all<UserTradeView>(
    `select tr.id, tr.side, tr.source, k.symbol, k.color, tr.quantity, tr.price, tr.notional, tr.realized_pnl as realizedPnl,
      tr.created_at as createdAt, st.handle as copiedHandle, tr.copied_from_trade_id as copiedTradeId
    from trades tr join tokens k on k.id = tr.token_id
    left join trades src on src.id = tr.copied_from_trade_id
    left join traders st on st.id = src.trader_id
    where tr.user_id = ? order by tr.created_at desc, tr.id desc limit 100`,
    userId,
  );
  const copies = bools(
    all<
      CopySettingsView & {
        handle: string;
        displayName: string;
        avatarSeed: string;
        copiedTrades: number;
        copiedRealized: number;
      }
    >(
      `select ${copySettingsCols},
        t.handle, t.display_name as displayName, t.avatar_seed as avatarSeed,
        (select count(*) from trades x where x.copy_settings_id = s.id) as copiedTrades,
        (select coalesce(sum(x.realized_pnl), 0) from trades x where x.copy_settings_id = s.id) as copiedRealized
      from copy_settings s join traders t on t.id = s.trader_id where s.user_id = ? order by s.created_at, s.id`,
      userId,
    ),
    ["enabled", "copySells"],
  );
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
    history,
    copies,
  };
}

export async function getMaxTraderTradeId(): Promise<number> {
  return one<{ id: number | null }>(`select max(id) as id from trades where trader_id is not null`)?.id ?? 0;
}

export async function getSimHealth(): Promise<{ step: number | null; lastTick: number | null }> {
  const row = one<{ step: number; lastTick: number }>(`select step, updated_at as lastTick from sim_state where id = 1`);
  return { step: row?.step ?? null, lastTick: row?.lastTick ?? null };
}
