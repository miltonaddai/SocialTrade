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
│  └─ db/                  PostgreSQL via Drizzle ORM: schema, migrations, seed,
│                          queries/mutations, simulator engine (+ integration tests)
├─ docker-compose.yml      optional local Postgres
└─ .env.example            local-only placeholder settings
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

- Node.js **20.12+** (22 LTS recommended) and npm 10+
- PostgreSQL **14+** running locally (16/17 recommended)

## Quick start

```bash
npm install
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
docker compose up -d          # or use a native Postgres install, see below
npm run db:setup              # migrate + seed 8 days of simulated history
npm run dev                   # http://localhost:3000
```

Production build:

```bash
npm run build
npm run start
```

The simulator starts automatically inside the web server (`SIM_AUTOSTART=true`) and ticks every 2 seconds. To run it as its own process instead, set `SIM_AUTOSTART=false` and run `npm run sim` in a second terminal. A Postgres advisory lock guarantees only one simulator drives the market at a time, so running both is safe.

### Native PostgreSQL on Windows (no Docker)

1. Install PostgreSQL from the official Windows installer (postgresql.org/download/windows). During setup, set a password for the `postgres` superuser and keep port **5432**.
2. Create the database. In PowerShell:
   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -c "CREATE DATABASE socialtrade;"
   ```
   (Adjust `17` to your installed version.)
3. Copy the env file and update the password if you didn't use `postgres`:
   ```powershell
   Copy-Item .env.example .env
   # edit .env -> DATABASE_URL=postgresql://postgres:<your-password>@localhost:5432/socialtrade
   ```
4. Run `npm run db:setup`, then `npm run dev`.

If `psql` isn't found, use the full path above or add `C:\Program Files\PostgreSQL\17\bin` to your PATH. Make sure the "postgresql-x64-17" service is running (Services app).

## Scripts (repo root)

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js app |
| `npm run db:migrate` | Apply Drizzle migrations from `packages/db/drizzle` |
| `npm run db:seed` | Wipe and reseed tokens, traders, demo user, 8 days of ticks/candles/trades, likes, comments, notifications |
| `npm run db:setup` | migrate + seed |
| `npm run db:reset` | Drop everything, migrate, seed |
| `npm run db:generate` | Generate a new migration after editing `packages/db/src/schema.ts` |
| `npm run sim` | Run the simulator as a standalone process |
| `npm run typecheck` / `lint` / `test` | Quality checks (`npm run check` runs all three) |

The database integration tests in `packages/db` run against `DATABASE_URL` and skip themselves if no seeded database is reachable. They write a few demo rows (a like toggle, a comment, a tiny paper trade); run `npm run db:seed` afterwards for a pristine dataset.

## Environment

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/socialtrade` | Local only |
| `SIM_AUTOSTART` | `true` | Run the simulator inside the web server |
| `SIM_TICK_MS` | `2000` | Tick interval |
| `SIM_ACTIVITY_BOOST` | `12` | Multiplies simulated trader activity so the live feed stays busy |

`.env` is read from the repo root (the nearest `.env` walking up from the working directory).

## How it works

### Simulator
Each tick (one database transaction):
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
`/api/stream` is a Server-Sent Events endpoint that polls Postgres every 1.5 s and pushes prices, new trades and the unread notification count. One `EventSource` is shared by the whole UI.

### Plugging in real data later
- Implement `PriceFeed` and `TraderActivityFeed` (`packages/core/src/datasource.ts`) and pass them to `startSimulator({ priceFeed, activityFeed })` in `packages/db/src/engine.ts`.
- Read-side contracts (`MarketDataSource`, `TraderDataSource`) are implemented by `PostgresDataSource` (db) and `InMemoryDataSource` (mock-data).
- Authentication goes through `AuthProvider` (`packages/core/src/auth.ts`); the app uses a demo provider in `apps/web/lib/auth.ts` that always returns the single demo user. Replace it with a real provider without touching pages.

## Data policy

All seed data is deliberately, obviously fake: handles like `@demo_trader_01`, `@MockWhale`, `@TestTrader`; names like "Test User 01"; tokens `$DEMO`, `$MOCK`, `$FAKE`, `$TEST`, `$SAMPLE`; addresses like `0xDEMO000000000000000000000000000000000001`. There are no real people, contact details, locations, wallet addresses or contracts, and no credentials of any kind in the repo.
