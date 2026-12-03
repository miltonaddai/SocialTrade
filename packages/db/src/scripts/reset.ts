import { sql } from "drizzle-orm";
import { closeDb, getDb } from "../client";

/** Drops every SocialTrade table, enum and the migration journal. Local development only. */
async function main() {
  const db = getDb();
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`create schema public`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  console.log("Database reset.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
