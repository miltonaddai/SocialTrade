# SocialTrade

A mobile-first **social trading** web app: follow traders, watch their trades land in a live feed, and copy them with one tap into a **paper portfolio**.

> **Demo / paper trading only.** Every trader, token, price, address and trade is simulated locally. There is no real money, no real market data, and nothing in the app talks to the internet at runtime.

## What's inside

```
socialtrade/
├─ apps/
│  └─ web/                 Next.js (App Router) + TypeScript + Tailwind UI
│     ├─ app/              pages, server actions, API routes (SSE stream, feed, charts, health)
│     ├─ components/       feed cards, charts, trade ticket, copy settings, generated avatars
│     ├─ lib/auth.ts       demo auth provider (implements the AuthProvider interface)
│     └─ instrumentation.ts  starts the market simulator inside the server process
├─ packages/
│  ├─ core/                domain types, data-source + auth interfaces, PnL math,
│  │                       copy-trade sizing, candles, formatting (+ vitest tests)
│  ├─ mock-data/           seeded PRNG, fake tokens/traders, price walk, trader
│  │                       behaviour, in-memory history simulator (+ tests)
│  └─ db/                  embedded SQLite (Node's built-in node:sqlite): schema,
│                          seed, queries/mutations, simulator engine (+ integration tests)
├─ data/                   the SQLite database file (created on first run, git-ignored)
└─ .env.example            optional local settings
```

## Features

- **Home feed** of live trades (For you = followed + trending traders, Following, Everyone) with buy/sell, token, size, PnL, likes and comments. New trades stream in over Server-Sent Events.
- **Trader profiles**: generated avatar, bio, fake wallet, followers, all-time / 24h / 7d PnL, return, win rate, equity, PnL chart, holdings and trade history.
- **Follow / unfollow** and **copy trading** per trader: fixed amount or % of the trader's size, optional max per trade, optional proportional sell mirroring. The simulator mirrors every new trade into your paper portfolio automatically; if your balance is short it uses what's left, and skips with a notification below $1.
- **Token pages**: live price, line or candlestick chart (1H / 1D / 7D), 24h stats, traders holding it, recent trades, and a buy/sell ticket using your paper balance.
- **Leaderboard** by PnL for 24h, 7 days and all-time.
- **Search** for traders and tokens.
- **Notifications** for followed traders' trades, executed copies and skipped copies (unread badge updates live).
- **Portfolio**: paper balance, equity, positions with average cost, realized/unrealized PnL, copy-trading summary and full trade history (manual vs copied).

All market activity comes from a deterministic simulator seeded with a fixed seed, so the history is reproducible.

## Requirements

- Node.js **22.13+** (24 LTS recommended) and npm 10+

That's it. The database is a single SQLite file using Node's built-in `node:sqlite` module: no database server, no Docker, no credentials, and no network access at runtime. It works in an offline sandbox once `npm install` has been run (or `node_modules` is provided).

## Quick start

```bash
npm install
npm run dev                   # http://localhost:3000
```

On first start the server creates `data/socialtrade.db` and seeds 8 days of simulated history automatically (under a second). To (re)seed by hand, run `npm run db:setup`. Optionally copy `.env.example` to `.env` to change settings.

Production build:

```bash
npm run build
npm run start
```

The simulator starts automatically inside the web server (`SIM_AUTOSTART=true`) and ticks every 2 seconds. To run it as its own process instead, set `SIM_AUTOSTART=false` and run `npm run sim` in a second terminal. A lease row in the database makes sure only one process drives the market at a time; if that process stops, another takes over within about 30 seconds, so running both is safe.

## Scripts (repo root)

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js app |
| `npm run db:seed` / `db:setup` | Wipe and reseed tokens, traders, demo user, 8 days of ticks/candles/trades, likes, comments, notifications |
| `npm run db:reset` | Delete the database file, then seed a fresh one |
| `npm run sim` | Run the simulator as a standalone process |
| `npm run typecheck` / `lint` / `test` | Quality checks (`npm run check` runs all three) |

The schema lives in `packages/db/src/schema.ts` and is applied automatically (`create table if not exists`) whenever the database is opened. After changing it, bump `SCHEMA_VERSION` and run `npm run db:reset`.

The database integration tests in `packages/db` seed a throwaway SQLite file in the system temp folder, so they always run and never touch `data/`.

## Environment

| Variable | Default | Notes |
| --- | --- | --- |
| `SOCIALTRADE_DB_PATH` | `data/socialtrade.db` | SQLite file; relative paths resolve from the repo root |
| `SIM_AUTOSTART` | `true` | Run the simulator inside the web server |
| `SIM_TICK_MS` | `2000` | Tick interval |
| `SIM_ACTIVITY_BOOST` | `12` | Multiplies simulated trader activity so the live feed stays busy |

`.env` is read from the repo root (the nearest `.env` walking up from the working directory).

## How it works

### Simulator
Each tick, the price and activity feeds run first; every write then happens in one SQLite transaction:
1. A `PriceFeed` produces the next price per token (mean-reverting random walk with occasional jumps). Ticks are stored, and 5-minute and 1-hour candles are upserted.
2. A `TraderActivityFeed` decides which simulated traders trade. Each trader has a style (momentum, contrarian, whale, scalper, long-term, mixed), a skill level, risk appetite and activity rate.
3. Each trade updates the trader's cash and position, is written to `trades`, notifies followers, and is mirrored into the portfolio of anyone copying that trader.
4. Trader equity is snapshotted once a minute (used by PnL charts and ranged leaderboards).

Randomness is derived from `seed + step`, so a given database state always advances the same way.

### PnL
`packages/core/src/pnl.ts` uses **average cost basis**: buys re-average the cost, sells realize `(price − avgCost) × qty` and leave the basis unchanged, a fully closed position resets the basis. Unrealized PnL marks open positions to the latest price. Trading is fee-free.

### Copy sizing
`packages/core/src/copy.ts`:
- **Fixed**: spend a set amount per copied buy.
- **Percent**: spend N% of the trader's buy notional.
- **Max per trade** caps either mode.
- **Insufficient balance**: spend the remaining balance (partial copy) or skip below $1.
- **Sells** mirror the *fraction* the trader sold (trader sells 25% → you sell 25% of your position).

### Live updates
`/api/stream` is a Server-Sent Events endpoint that polls the database every 1.5 s and pushes prices, new trades and the unread notification count. One `EventSource` is shared by the whole UI.

### Plugging in real data later
- Implement `PriceFeed` and `TraderActivityFeed` (`packages/core/src/datasource.ts`) and pass them to `startSimulator({ priceFeed, activityFeed })` in `packages/db/src/engine.ts`.
- Read-side contracts (`MarketDataSource`, `TraderDataSource`) are implemented by `SqliteDataSource` (db) and `InMemoryDataSource` (mock-data).
- Authentication goes through `AuthProvider` (`packages/core/src/auth.ts`); the app uses a demo provider in `apps/web/lib/auth.ts` that always returns the single demo user. Replace it with a real provider without touching pages.

## Data policy

All seed data is deliberately, obviously fake: handles like `@demo_trader_01`, `@MockWhale`, `@TestTrader`; names like "Test User 01"; tokens `$DEMO`, `$MOCK`, `$FAKE`, `$TEST`, `$SAMPLE`; addresses like `0xDEMO000000000000000000000000000000000001`. There are no real people, contact details, locations, wallet addresses or contracts, and no credentials of any kind in the repo.
