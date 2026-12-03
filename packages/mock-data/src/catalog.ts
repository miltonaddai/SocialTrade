import type { TraderStyle } from "@socialtrade/core";

/**
 * Obviously fake catalog data. Every handle, name, token and address here is
 * invented for the demo and intentionally looks like placeholder data.
 */

/** Builds an obviously fake 42-character address, e.g. 0xDEMO000...0001. */
export function fakeAddress(tag: string, n: number): string {
  const body = tag.toUpperCase();
  return `0x${body}${String(n).padStart(40 - body.length, "0")}`;
}

export interface TokenSeed {
  symbol: string;
  name: string;
  description: string;
  color: string;
  initialPrice: number;
  /** Volatility per sqrt(minute). */
  volatility: number;
}

export const TOKEN_SEEDS: TokenSeed[] = [
  { symbol: "DEMO", name: "Demo Coin", description: "The flagship placeholder token of the demo market.", color: "#7c5cff", initialPrice: 1.25, volatility: 0.0022 },
  { symbol: "MOCK", name: "Mock Token", description: "A mock asset that only exists inside the simulator.", color: "#22c55e", initialPrice: 0.042, volatility: 0.0035 },
  { symbol: "FAKE", name: "Fake Finance", description: "Fake yields, fake charts, real fun. Simulation only.", color: "#f97316", initialPrice: 0.00085, volatility: 0.0048 },
  { symbol: "TEST", name: "Test Asset", description: "Used to test things. Has no value outside this app.", color: "#06b6d4", initialPrice: 12.4, volatility: 0.0016 },
  { symbol: "SAMPLE", name: "Sample Share", description: "A sample token for sample traders.", color: "#eab308", initialPrice: 3.3, volatility: 0.002 },
  { symbol: "DUMMY", name: "Dummy Dollar", description: "Not a dollar. Not anything. A dummy.", color: "#ec4899", initialPrice: 0.18, volatility: 0.003 },
  { symbol: "PLACEHOLDR", name: "Placeholder", description: "Lorem ipsum of tokens.", color: "#a3e635", initialPrice: 0.0061, volatility: 0.0042 },
  { symbol: "NOTREAL", name: "Not Real Network", description: "As the name says: not real.", color: "#38bdf8", initialPrice: 27.5, volatility: 0.0014 },
  { symbol: "SIMU", name: "Simu Coin", description: "Born in a random number generator.", color: "#f43f5e", initialPrice: 0.77, volatility: 0.0028 },
  { symbol: "PAPER", name: "Paper Hands", description: "The official token of paper trading.", color: "#94a3b8", initialPrice: 0.0123, volatility: 0.0039 },
];

export interface TraderSeed {
  handle: string;
  displayName: string;
  bio: string;
  style: TraderStyle;
  /** Trades per hour before any activity boost. */
  activity: number;
  skill: number;
  risk: number;
  startingBalance: number;
  baseFollowers: number;
}

const BIO_SUFFIX = "Simulated account for demo purposes.";

export const TRADER_SEEDS: TraderSeed[] = [
  { handle: "demo_trader_01", displayName: "Test User 01", bio: `Momentum chaser on the demo market. ${BIO_SUFFIX}`, style: "momentum", activity: 2.2, skill: 0.72, risk: 0.18, startingBalance: 25_000, baseFollowers: 4210 },
  { handle: "MockWhale", displayName: "Mock Whale", bio: `Big fake bags, bigger fake conviction. ${BIO_SUFFIX}`, style: "whale", activity: 0.9, skill: 0.66, risk: 0.22, startingBalance: 750_000, baseFollowers: 18_900 },
  { handle: "TestTrader", displayName: "Test Trader", bio: `Testing strategies in production (of a simulator). ${BIO_SUFFIX}`, style: "random", activity: 1.6, skill: 0.5, risk: 0.15, startingBalance: 15_000, baseFollowers: 1320 },
  { handle: "demo_trader_02", displayName: "Test User 02", bio: `Buys dips, sells rips, mostly on paper. ${BIO_SUFFIX}`, style: "contrarian", activity: 1.8, skill: 0.64, risk: 0.14, startingBalance: 20_000, baseFollowers: 2890 },
  { handle: "demo_trader_03", displayName: "Test User 03", bio: `Fast in, fast out. ${BIO_SUFFIX}`, style: "scalper", activity: 3.4, skill: 0.58, risk: 0.1, startingBalance: 12_000, baseFollowers: 3600 },
  { handle: "SampleSniper", displayName: "Sample Sniper", bio: `Snipes sample tokens at sample prices. ${BIO_SUFFIX}`, style: "momentum", activity: 2.6, skill: 0.61, risk: 0.2, startingBalance: 30_000, baseFollowers: 7450 },
  { handle: "PaperHands_Test", displayName: "Paper Hands (Test)", bio: `Sells at the first red candle. ${BIO_SUFFIX}`, style: "scalper", activity: 2.9, skill: 0.42, risk: 0.12, startingBalance: 8_000, baseFollowers: 640 },
  { handle: "DemoDiamondHands", displayName: "Demo Diamond Hands", bio: `Never sells. Almost. ${BIO_SUFFIX}`, style: "hodler", activity: 0.6, skill: 0.6, risk: 0.25, startingBalance: 40_000, baseFollowers: 5120 },
  { handle: "NotARealTrader", displayName: "Not A Real Trader", bio: `Exactly what the name says. ${BIO_SUFFIX}`, style: "random", activity: 1.4, skill: 0.48, risk: 0.16, startingBalance: 10_000, baseFollowers: 980 },
  { handle: "FakeDegen", displayName: "Fake Degen", bio: `Max fake leverage energy, zero real money. ${BIO_SUFFIX}`, style: "momentum", activity: 3.1, skill: 0.45, risk: 0.35, startingBalance: 9_000, baseFollowers: 2240 },
  { handle: "demo_trader_04", displayName: "Test User 04", bio: `Long-term demo investor. ${BIO_SUFFIX}`, style: "hodler", activity: 0.7, skill: 0.62, risk: 0.2, startingBalance: 22_000, baseFollowers: 1150 },
  { handle: "demo_trader_05", displayName: "Test User 05", bio: `Contrarian by default. ${BIO_SUFFIX}`, style: "contrarian", activity: 1.5, skill: 0.55, risk: 0.13, startingBalance: 18_000, baseFollowers: 870 },
  { handle: "MockMarketMaker", displayName: "Mock Market Maker", bio: `Provides fake liquidity all day. ${BIO_SUFFIX}`, style: "scalper", activity: 4.0, skill: 0.53, risk: 0.06, startingBalance: 120_000, baseFollowers: 3010 },
  { handle: "SampleSwing", displayName: "Sample Swing", bio: `Swing trades the sample market. ${BIO_SUFFIX}`, style: "momentum", activity: 1.2, skill: 0.67, risk: 0.17, startingBalance: 35_000, baseFollowers: 6120 },
  { handle: "TestWhale_02", displayName: "Test Whale 02", bio: `The second-largest fake whale. ${BIO_SUFFIX}`, style: "whale", activity: 0.8, skill: 0.57, risk: 0.2, startingBalance: 400_000, baseFollowers: 9800 },
  { handle: "demo_trader_06", displayName: "Test User 06", bio: `Random walk enjoyer. ${BIO_SUFFIX}`, style: "random", activity: 1.9, skill: 0.5, risk: 0.14, startingBalance: 11_000, baseFollowers: 410 },
  { handle: "PlaceholderPro", displayName: "Placeholder Pro", bio: `Professional placeholder. ${BIO_SUFFIX}`, style: "contrarian", activity: 1.3, skill: 0.7, risk: 0.15, startingBalance: 28_000, baseFollowers: 5530 },
  { handle: "DummyAlpha", displayName: "Dummy Alpha", bio: `Alpha that is entirely dummy. ${BIO_SUFFIX}`, style: "momentum", activity: 2.0, skill: 0.6, risk: 0.19, startingBalance: 16_000, baseFollowers: 2730 },
];

export const DEMO_USER_SEED = {
  handle: "demo_you",
  displayName: "Demo User",
  bio: "This is you. Everything here is paper money.",
  startingBalance: 10_000,
};

/** Canned, generic comments posted by simulated traders. */
export const COMMENT_SNIPPETS = [
  "Nice entry 👀",
  "Copying this one on paper.",
  "Bold move, test pilot.",
  "Chart looks clean here.",
  "Taking profits already?",
  "This is the way (in the simulator).",
  "Fake money, real conviction.",
  "Following for more demo alpha.",
  "Risky size, respect.",
  "I sold too early again.",
  "Who is still holding?",
  "Simulated gains are still gains.",
];
