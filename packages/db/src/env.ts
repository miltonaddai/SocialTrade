import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

let loaded = false;
let root: string | undefined;

/** Repo root: the nearest ancestor of the working directory whose package.json declares workspaces. */
export function repoRoot(): string {
  if (root) return root;
  let dir = resolve(/*turbopackIgnore: true*/ process.cwd());
  for (let i = 0; i < 8; i++) {
    const pkg = join(/*turbopackIgnore: true*/ dir, "package.json");
    if (existsSync(pkg)) {
      try {
        if (JSON.parse(readFileSync(pkg, "utf8")).workspaces) return (root = dir);
      } catch {
        // Unreadable package.json: keep walking up.
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return (root = resolve(/*turbopackIgnore: true*/ process.cwd()));
}

/** Load the nearest .env walking up from the working directory (first match wins, existing vars are kept). */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  let dir = resolve(/*turbopackIgnore: true*/ process.cwd());
  for (let i = 0; i < 6; i++) {
    const file = join(/*turbopackIgnore: true*/ dir, ".env");
    if (existsSync(file)) {
      try {
        process.loadEnvFile(file);
      } catch {
        // Ignore malformed files; defaults below still apply.
      }
      return;
    }
    const parent = dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

/** SQLite database file. Defaults to `<repo>/data/socialtrade.db`; relative paths resolve from the repo root. */
export function databasePath(): string {
  loadEnv();
  const p = process.env.SOCIALTRADE_DB_PATH || join("data", "socialtrade.db");
  return isAbsolute(p) ? p : join(/*turbopackIgnore: true*/ repoRoot(), p);
}

export function envNumber(name: string, fallback: number): number {
  loadEnv();
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

export function envFlag(name: string, fallback: boolean): boolean {
  loadEnv();
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  return v === "1" || v.toLowerCase() === "true";
}
