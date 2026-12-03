import { closeDb } from "../client";
import { seedDatabase } from "../seed";

try {
  seedDatabase();
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
