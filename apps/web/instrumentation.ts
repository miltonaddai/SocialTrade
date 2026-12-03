/**
 * Runs once when the Node.js server starts: seeds the local SQLite database if
 * it is empty, then starts the market simulator (disable with SIM_AUTOSTART=false).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { envFlag, getDemoUser, seedDatabase } = await import("@socialtrade/db");
  if (!(await getDemoUser())) {
    console.log("[db] empty database, seeding demo data ...");
    seedDatabase((m) => console.log(`[db] ${m}`));
  }
  if (!envFlag("SIM_AUTOSTART", true)) return;
  const { startSimulator } = await import("@socialtrade/db/engine");
  startSimulator();
}
