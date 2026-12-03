import { rmSync } from "node:fs";
import { closeDb } from "../client";
import { databasePath } from "../env";

/** Deletes the local SQLite database file (and its WAL/SHM side files). Local development only. */
await closeDb();
const file = databasePath();
for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
console.log(`Database reset: removed ${file}`);
