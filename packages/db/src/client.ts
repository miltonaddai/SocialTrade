import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseUrl } from "./env";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Sql = postgres.Sql;

interface DbGlobal {
  __socialtradeSql?: Sql;
  __socialtradeDb?: Db;
}

const g = globalThis as unknown as DbGlobal;

/** Shared connection pool (cached on globalThis so dev hot reloads don't leak connections). */
export function getSql(): Sql {
  if (!g.__socialtradeSql) {
    g.__socialtradeSql = postgres(databaseUrl(), { max: 10, idle_timeout: 30, onnotice: () => {} });
  }
  return g.__socialtradeSql;
}

export function getDb(): Db {
  if (!g.__socialtradeDb) g.__socialtradeDb = drizzle(getSql(), { schema });
  return g.__socialtradeDb;
}

export async function closeDb(): Promise<void> {
  const s = g.__socialtradeSql;
  g.__socialtradeSql = undefined;
  g.__socialtradeDb = undefined;
  if (s) await s.end({ timeout: 5 });
}
