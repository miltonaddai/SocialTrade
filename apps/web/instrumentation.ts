/** Starts the local market simulator inside the Node.js server process (disable with SIM_AUTOSTART=false). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { envFlag } = await import("@socialtrade/db");
  if (!envFlag("SIM_AUTOSTART", true)) return;
  const { startSimulator } = await import("@socialtrade/db/engine");
  startSimulator();
}
