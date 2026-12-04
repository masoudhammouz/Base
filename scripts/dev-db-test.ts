/**
 * Shared setup for the DB security tests (scripts/test-*-guards.ts). Import it FIRST.
 *
 * - Refuses to run unless TEST_DB_HOST is exactly the host in DATABASE_URL, so a test
 *   can't write to a database by accident (never set it to a production host).
 * - Gives app code what Next's server normally provides, so src/lib can run outside a
 *   request: AsyncLocalStorage, and a no-op data cache (every read goes to the DB).
 *
 *   TEST_DB_HOST=<dev DB host> npx tsx --conditions=react-server scripts/test-<name>-guards.ts
 */
import "./env";
import { AsyncLocalStorage } from "node:async_hooks";

const host = new URL(process.env.DATABASE_URL ?? "postgres://none").hostname;
if (!process.env.TEST_DB_HOST || process.env.TEST_DB_HOST !== host) {
  console.error(`Refused: set TEST_DB_HOST to the database host (${host}) to confirm it is a dev/test database.`);
  process.exit(1);
}

const g = globalThis as unknown as { AsyncLocalStorage: unknown; __incrementalCache: unknown; pgPool?: { end(): Promise<void> } };
g.AsyncLocalStorage = AsyncLocalStorage;
g.__incrementalCache = {
  isOnDemandRevalidate: false,
  generateSimpleCacheKey: async (k: string) => k,
  get: async () => null,
  set: async () => {},
};

/** Close the app's DB pool (src/db keeps it on globalThis outside production). */
export async function closeDb() {
  await g.pgPool?.end();
}

/** Runs the checks, always runs cleanup, prints results; exit code 1 on any failure. */
export async function runChecks(name: string, checks: (pass: (msg: string) => void) => Promise<void>, cleanup: () => Promise<Record<string, number>>) {
  const results: string[] = [];
  let failed: unknown = null;
  try {
    await checks((msg) => results.push(`✔ ${msg}`));
  } catch (e) {
    failed = e;
  } finally {
    let left: Record<string, number> | string;
    try {
      left = await cleanup();
    } catch (e) {
      left = `CLEANUP FAILED: ${(e as Error).message}`;
      failed ??= e;
    }
    console.log(`── ${name}`);
    console.log(results.join("\n"));
    console.log(`cleanup → left behind: ${typeof left === "string" ? left : JSON.stringify(left)}`);
    await closeDb();
  }
  if (failed) {
    console.error("✖ FAILED:", failed);
    process.exit(1);
  }
}
