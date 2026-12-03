import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const tradeSide = pgEnum("trade_side", ["buy", "sell"]);
export const tradeSource = pgEnum("trade_source", ["sim", "manual", "copy"]);
export const copyMode = pgEnum("copy_mode", ["fixed", "percent"]);
export const candleInterval = pgEnum("candle_interval", ["5m", "1h"]);
export const notificationType = pgEnum("notification_type", ["trader_trade", "copy_executed", "copy_skipped", "system"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** App users. The demo runs as a single demo user until real auth is added. */
export const users = pgTable("users", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  handle: text("handle").notNull().unique(),
  displayName: text("display_name").notNull(),
  bio: text("bio").notNull().default(""),
  avatarSeed: text("avatar_seed").notNull(),
  cashBalance: doublePrecision("cash_balance").notNull(),
  startingBalance: doublePrecision("starting_balance").notNull(),
  isDemo: boolean("is_demo").notNull().default(true),
  createdAt: createdAt(),
});

/** Simulated traders whose activity appears in the feed. */
export const traders = pgTable("traders", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  handle: text("handle").notNull().unique(),
  displayName: text("display_name").notNull(),
  bio: text("bio").notNull().default(""),
  avatarSeed: text("avatar_seed").notNull(),
  wallet: text("wallet").notNull().unique(),
  style: text("style").notNull(),
  activity: doublePrecision("activity").notNull(),
  skill: doublePrecision("skill").notNull(),
  risk: doublePrecision("risk").notNull(),
  baseFollowers: integer("base_followers").notNull().default(0),
  cashBalance: doublePrecision("cash_balance").notNull(),
  startingBalance: doublePrecision("starting_balance").notNull(),
  createdAt: createdAt(),
});

export const tokens = pgTable("tokens", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  symbol: text("symbol").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  contractAddress: text("contract_address").notNull().unique(),
  color: text("color").notNull(),
  initialPrice: doublePrecision("initial_price").notNull(),
  anchorPrice: doublePrecision("anchor_price").notNull(),
  volatility: doublePrecision("volatility").notNull(),
  lastPrice: doublePrecision("last_price").notNull(),
  lastTickAt: timestamp("last_tick_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const priceTicks = pgTable(
  "price_ticks",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    tokenId: integer("token_id")
      .notNull()
      .references(() => tokens.id, { onDelete: "cascade" }),
    price: doublePrecision("price").notNull(),
    volume: doublePrecision("volume").notNull().default(0),
    ts: timestamp("ts", { withTimezone: true }).notNull(),
  },
  (t) => [index("price_ticks_token_ts_idx").on(t.tokenId, t.ts)],
);

export const candles = pgTable(
  "candles",
  {
    tokenId: integer("token_id")
      .notNull()
      .references(() => tokens.id, { onDelete: "cascade" }),
    interval: candleInterval("interval").notNull(),
    bucketStart: timestamp("bucket_start", { withTimezone: true }).notNull(),
    open: doublePrecision("open").notNull(),
    high: doublePrecision("high").notNull(),
    low: doublePrecision("low").notNull(),
    close: doublePrecision("close").notNull(),
    volume: doublePrecision("volume").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.tokenId, t.interval, t.bucketStart] })],
);

/** Trades by simulated traders, manual paper trades, and copy trades. Exactly one actor per row. */
export const trades = pgTable(
  "trades",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    traderId: integer("trader_id").references(() => traders.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    tokenId: integer("token_id")
      .notNull()
      .references(() => tokens.id, { onDelete: "cascade" }),
    side: tradeSide("side").notNull(),
    quantity: doublePrecision("quantity").notNull(),
    price: doublePrecision("price").notNull(),
    notional: doublePrecision("notional").notNull(),
    realizedPnl: doublePrecision("realized_pnl"),
    source: tradeSource("source").notNull(),
    copiedFromTradeId: integer("copied_from_trade_id").references((): AnyPgColumn => trades.id, { onDelete: "set null" }),
    copySettingsId: integer("copy_settings_id").references((): AnyPgColumn => copySettings.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    check("trades_one_actor", sql`(${t.traderId} is null) <> (${t.userId} is null)`),
    index("trades_created_idx").on(t.createdAt),
    index("trades_trader_created_idx").on(t.traderId, t.createdAt),
    index("trades_user_created_idx").on(t.userId, t.createdAt),
    index("trades_token_created_idx").on(t.tokenId, t.createdAt),
  ],
);

export const copySettings = pgTable(
  "copy_settings",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    traderId: integer("trader_id")
      .notNull()
      .references(() => traders.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(true),
    mode: copyMode("mode").notNull().default("fixed"),
    fixedAmount: doublePrecision("fixed_amount").notNull().default(100),
    percent: doublePrecision("percent").notNull().default(10),
    maxPerTrade: doublePrecision("max_per_trade"),
    copySells: boolean("copy_sells").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("copy_settings_user_trader_idx").on(t.userId, t.traderId)],
);

/** Open (or closed, quantity 0) positions with average-cost basis. Exactly one owner per row. */
export const positions = pgTable(
  "positions",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    traderId: integer("trader_id").references(() => traders.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    tokenId: integer("token_id")
      .notNull()
      .references(() => tokens.id, { onDelete: "cascade" }),
    quantity: doublePrecision("quantity").notNull().default(0),
    avgCost: doublePrecision("avg_cost").notNull().default(0),
    realizedPnl: doublePrecision("realized_pnl").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("positions_one_owner", sql`(${t.traderId} is null) <> (${t.userId} is null)`),
    uniqueIndex("positions_trader_token_idx").on(t.traderId, t.tokenId).where(sql`${t.traderId} is not null`),
    uniqueIndex("positions_user_token_idx").on(t.userId, t.tokenId).where(sql`${t.userId} is not null`),
  ],
);

export const follows = pgTable(
  "follows",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    traderId: integer("trader_id")
      .notNull()
      .references(() => traders.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.traderId] })],
);

/** Likes from the user or from simulated traders. */
export const likes = pgTable(
  "likes",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    tradeId: integer("trade_id")
      .notNull()
      .references(() => trades.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    traderId: integer("trader_id").references(() => traders.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    check("likes_one_actor", sql`(${t.traderId} is null) <> (${t.userId} is null)`),
    uniqueIndex("likes_trade_user_idx").on(t.tradeId, t.userId).where(sql`${t.userId} is not null`),
    uniqueIndex("likes_trade_trader_idx").on(t.tradeId, t.traderId).where(sql`${t.traderId} is not null`),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    tradeId: integer("trade_id")
      .notNull()
      .references(() => trades.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    traderId: integer("trader_id").references(() => traders.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("comments_one_actor", sql`(${t.traderId} is null) <> (${t.userId} is null)`),
    index("comments_trade_idx").on(t.tradeId, t.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: notificationType("type").notNull(),
    traderId: integer("trader_id").references(() => traders.id, { onDelete: "cascade" }),
    tradeId: integer("trade_id").references(() => trades.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_created_idx").on(t.userId, t.createdAt)],
);

/** Periodic equity snapshots used for PnL charts and ranged leaderboards. */
export const traderSnapshots = pgTable(
  "trader_snapshots",
  {
    traderId: integer("trader_id")
      .notNull()
      .references(() => traders.id, { onDelete: "cascade" }),
    ts: timestamp("ts", { withTimezone: true }).notNull(),
    equity: doublePrecision("equity").notNull(),
    pnl: doublePrecision("pnl").notNull(),
  },
  (t) => [primaryKey({ columns: [t.traderId, t.ts] })],
);

/** Single-row simulator state so live ticks stay deterministic across restarts. */
export const simState = pgTable("sim_state", {
  id: integer("id").primaryKey().default(1),
  seed: text("seed").notNull(),
  step: integer("step").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
