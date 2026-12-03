import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import { databasePath } from "./env";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema";

/**
 * Embedded SQLite via Node's built-in `node:sqlite` module: a single local
 * file, no server, no network and no third-party driver.
 */
export type Db = DatabaseSync;
export type Param = SQLInputValue | boolean | undefined;

interface DbGlobal {
  __socialtradeDb?: Db;
  __socialtradeTxDepth?: number;
}

const g = globalThis as unknown as DbGlobal;

function open(file: string): Db {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    pragma journal_mode = wal;
    pragma synchronous = normal;
    pragma busy_timeout = 10000;
    pragma foreign_keys = on;
  `);
  migrate(db);
  return db;
}

/** Create any missing tables/indexes and stamp the schema version. */
export function migrate(db: Db): void {
  db.exec(SCHEMA_SQL);
  db.exec(`pragma user_version = ${SCHEMA_VERSION}`);
}

/** Shared connection (cached on globalThis so dev hot reloads reuse it). */
export function getDb(): Db {
  if (!g.__socialtradeDb) g.__socialtradeDb = open(databasePath());
  return g.__socialtradeDb;
}

export async function closeDb(): Promise<void> {
  const db = g.__socialtradeDb;
  g.__socialtradeDb = undefined;
  db?.close();
}

const statements = new WeakMap<Db, Map<string, StatementSync>>();

/** Prepared statements are cached per connection and SQL text. */
function stmt(query: string): StatementSync {
  const db = getDb();
  let cache = statements.get(db);
  if (!cache) statements.set(db, (cache = new Map()));
  let s = cache.get(query);
  if (!s) cache.set(query, (s = db.prepare(query)));
  return s;
}

function bind(params: Param[]): SQLInputValue[] {
  return params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p));
}

/** node:sqlite rows have a null prototype; copy them into plain objects (React can't serialize the former). */
const plain = <T>(row: unknown): T => ({ ...(row as object) }) as T;

/** All rows of a query. */
export function all<T>(query: string, ...params: Param[]): T[] {
  return stmt(query).all(...bind(params)).map((r) => plain<T>(r));
}

/** First row of a query, or undefined. */
export function one<T>(query: string, ...params: Param[]): T | undefined {
  const row = stmt(query).get(...bind(params));
  return row === undefined ? undefined : plain<T>(row);
}

/** Run a statement; returns the number of changed rows and the last inserted rowid. */
export function run(query: string, ...params: Param[]): { changes: number; lastId: number } {
  const r = stmt(query).run(...bind(params));
  return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
}

/** Insert one row from an object of column → value; returns the new rowid. */
export function insert(table: string, row: Record<string, Param>, conflict: "" | "or ignore" = ""): number {
  const cols = Object.keys(row);
  return run(
    `insert ${conflict} into ${table} (${cols.join(", ")}) values (${cols.map(() => "?").join(", ")})`,
    ...cols.map((c) => row[c]),
  ).lastId;
}

/** Insert many rows that share the same columns using one prepared statement. */
export function insertMany(table: string, rows: Record<string, Param>[], conflict: "" | "or ignore" = ""): number[] {
  if (rows.length === 0) return [];
  const cols = Object.keys(rows[0]!);
  const s = stmt(`insert ${conflict} into ${table} (${cols.join(", ")}) values (${cols.map(() => "?").join(", ")})`);
  return rows.map((r) => Number(s.run(...bind(cols.map((c) => r[c]))).lastInsertRowid));
}

/**
 * Run `fn` atomically. The callback is synchronous on purpose: node:sqlite
 * runs on one connection, so an `await` inside a transaction would let
 * unrelated queries slip into it. Nested calls join the outer transaction.
 */
export function transaction<T>(fn: () => T): T {
  const db = getDb();
  const depth = g.__socialtradeTxDepth ?? 0;
  if (depth > 0) return fn();
  db.exec("begin immediate");
  g.__socialtradeTxDepth = 1;
  try {
    const result = fn();
    db.exec("commit");
    return result;
  } catch (err) {
    try {
      db.exec("rollback");
    } catch {
      // Already rolled back by SQLite.
    }
    throw err;
  } finally {
    g.__socialtradeTxDepth = 0;
  }
}
