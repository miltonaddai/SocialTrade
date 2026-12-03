import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { closeDb, getDb } from "../client";
import { databaseUrl } from "../env";

const here = dirname(fileURLToPath(import.meta.url));

async function main() {
  const url = new URL(databaseUrl());
  console.log(`Migrating ${url.hostname}:${url.port || 5432}${url.pathname} ...`);
  await migrate(getDb(), { migrationsFolder: join(here, "..", "..", "drizzle") });
  console.log("Migrations applied.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
