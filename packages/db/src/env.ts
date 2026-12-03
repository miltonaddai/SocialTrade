import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** Local-only default; override with DATABASE_URL in the repo-root .env. */
export const DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/socialtrade";

let loaded = false;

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

export function databaseUrl(): string {
  loadEnv();
  return process.env.DATABASE_URL || DEFAULT_DATABASE_URL;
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
