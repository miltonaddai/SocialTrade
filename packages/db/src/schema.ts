/**
 * SQLite schema. Timestamps are INTEGER epoch milliseconds, booleans are
 * INTEGER 0/1. Bump SCHEMA_VERSION when changing DDL; the client applies it
 * on open (existing databases with an older version should be reset with
 * `npm run db:reset`).
 */
export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = /* sql */ `
-- App users. The demo runs as a single demo user until real auth is added.
create table if not exists users (
  id integer primary key,
  handle text not null unique,
  display_name text not null,
  bio text not null default '',
  avatar_seed text not null,
  cash_balance real not null,
  starting_balance real not null,
  is_demo integer not null default 1,
  created_at integer not null
);

-- Simulated traders whose activity appears in the feed.
create table if not exists traders (
  id integer primary key,
  handle text not null unique,
  display_name text not null,
  bio text not null default '',
  avatar_seed text not null,
  wallet text not null unique,
  style text not null,
  activity real not null,
  skill real not null,
  risk real not null,
  base_followers integer not null default 0,
  cash_balance real not null,
  starting_balance real not null,
  created_at integer not null
);

create table if not exists tokens (
  id integer primary key,
  symbol text not null unique,
  name text not null,
  description text not null default '',
  contract_address text not null unique,
  color text not null,
  initial_price real not null,
  anchor_price real not null,
  volatility real not null,
  last_price real not null,
  last_tick_at integer,
  created_at integer not null
);

create table if not exists price_ticks (
  id integer primary key,
  token_id integer not null references tokens(id) on delete cascade,
  price real not null,
  volume real not null default 0,
  ts integer not null
);
create index if not exists price_ticks_token_ts_idx on price_ticks(token_id, ts);
create index if not exists price_ticks_ts_idx on price_ticks(ts);

create table if not exists candles (
  token_id integer not null references tokens(id) on delete cascade,
  interval text not null check (interval in ('5m', '1h')),
  bucket_start integer not null,
  open real not null,
  high real not null,
  low real not null,
  close real not null,
  volume real not null default 0,
  primary key (token_id, interval, bucket_start)
) without rowid;

-- Trades by simulated traders, manual paper trades, and copy trades. Exactly one actor per row.
create table if not exists trades (
  id integer primary key,
  trader_id integer references traders(id) on delete cascade,
  user_id integer references users(id) on delete cascade,
  token_id integer not null references tokens(id) on delete cascade,
  side text not null check (side in ('buy', 'sell')),
  quantity real not null,
  price real not null,
  notional real not null,
  realized_pnl real,
  source text not null check (source in ('sim', 'manual', 'copy')),
  copied_from_trade_id integer references trades(id) on delete set null,
  copy_settings_id integer references copy_settings(id) on delete set null,
  created_at integer not null,
  check ((trader_id is null) <> (user_id is null))
);
create index if not exists trades_created_idx on trades(created_at);
create index if not exists trades_trader_created_idx on trades(trader_id, created_at);
create index if not exists trades_user_created_idx on trades(user_id, created_at);
create index if not exists trades_token_created_idx on trades(token_id, created_at);
create index if not exists trades_copy_settings_idx on trades(copy_settings_id);

create table if not exists copy_settings (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  trader_id integer not null references traders(id) on delete cascade,
  enabled integer not null default 1,
  mode text not null default 'fixed' check (mode in ('fixed', 'percent')),
  fixed_amount real not null default 100,
  percent real not null default 10,
  max_per_trade real,
  copy_sells integer not null default 1,
  created_at integer not null,
  updated_at integer not null
);
create unique index if not exists copy_settings_user_trader_idx on copy_settings(user_id, trader_id);

-- Open (or closed, quantity 0) positions with average-cost basis. Exactly one owner per row.
create table if not exists positions (
  id integer primary key,
  trader_id integer references traders(id) on delete cascade,
  user_id integer references users(id) on delete cascade,
  token_id integer not null references tokens(id) on delete cascade,
  quantity real not null default 0,
  avg_cost real not null default 0,
  realized_pnl real not null default 0,
  updated_at integer not null,
  check ((trader_id is null) <> (user_id is null))
);
create unique index if not exists positions_trader_token_idx on positions(trader_id, token_id) where trader_id is not null;
create unique index if not exists positions_user_token_idx on positions(user_id, token_id) where user_id is not null;
create index if not exists positions_token_idx on positions(token_id);

create table if not exists follows (
  user_id integer not null references users(id) on delete cascade,
  trader_id integer not null references traders(id) on delete cascade,
  created_at integer not null,
  primary key (user_id, trader_id)
) without rowid;
create index if not exists follows_trader_idx on follows(trader_id);

-- Likes from the user or from simulated traders.
create table if not exists likes (
  id integer primary key,
  trade_id integer not null references trades(id) on delete cascade,
  user_id integer references users(id) on delete cascade,
  trader_id integer references traders(id) on delete cascade,
  created_at integer not null,
  check ((trader_id is null) <> (user_id is null))
);
create index if not exists likes_trade_idx on likes(trade_id);
create unique index if not exists likes_trade_user_idx on likes(trade_id, user_id) where user_id is not null;
create unique index if not exists likes_trade_trader_idx on likes(trade_id, trader_id) where trader_id is not null;

create table if not exists comments (
  id integer primary key,
  trade_id integer not null references trades(id) on delete cascade,
  user_id integer references users(id) on delete cascade,
  trader_id integer references traders(id) on delete cascade,
  body text not null,
  created_at integer not null,
  check ((trader_id is null) <> (user_id is null))
);
create index if not exists comments_trade_idx on comments(trade_id, created_at);

create table if not exists notifications (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  type text not null check (type in ('trader_trade', 'copy_executed', 'copy_skipped', 'system')),
  trader_id integer references traders(id) on delete cascade,
  trade_id integer references trades(id) on delete cascade,
  title text not null,
  body text not null default '',
  read_at integer,
  created_at integer not null
);
create index if not exists notifications_user_created_idx on notifications(user_id, created_at);

-- Periodic equity snapshots used for PnL charts and ranged leaderboards.
create table if not exists trader_snapshots (
  trader_id integer not null references traders(id) on delete cascade,
  ts integer not null,
  equity real not null,
  pnl real not null,
  primary key (trader_id, ts)
) without rowid;

-- Single-row simulator state so live ticks stay deterministic across restarts.
create table if not exists sim_state (
  id integer primary key check (id = 1),
  seed text not null,
  step integer not null default 0,
  updated_at integer not null
);

-- Cross-process lease so only one process (web server or npm run sim) drives the market.
create table if not exists sim_lease (
  id integer primary key check (id = 1),
  owner text not null,
  expires_at integer not null
);
`;

/** Tables in dependency-safe delete order (children first). */
export const TABLES = [
  "notifications",
  "comments",
  "likes",
  "follows",
  "positions",
  "trades",
  "copy_settings",
  "trader_snapshots",
  "candles",
  "price_ticks",
  "sim_lease",
  "sim_state",
  "users",
  "traders",
  "tokens",
] as const;
