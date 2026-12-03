import { closeDb } from "../client";
import { startSimulator } from "../engine";

/** Standalone simulator process (use with SIM_AUTOSTART=false in the web app, or alongside it). */
const handle = startSimulator();

async function shutdown() {
  await handle.stop();
  await closeDb();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
