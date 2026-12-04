/**
 * Env for scripts and drizzle-kit, loaded like Next.js does: .env.local first,
 * then .env (a value in .env.local wins). So a test database in .env.local
 * (e.g. a Neon branch) is what `npm run setup` / seed / import scripts touch.
 */
import { config } from "dotenv";

/** The environment as given on the command line, before .env files are loaded (for safety switches like ALLOW_SEED). */
export const shellEnv: Readonly<Record<string, string | undefined>> = { ...process.env };

config({ path: [".env.local", ".env"], quiet: true });

/**
 * Direct (non-pooled) connection for migrations. DATABASE_URL is the pooled
 * Neon URL the site uses (host "ep-…-pooler.…"); migrations go to the same
 * database without "-pooler". Other hosts (local Postgres) are unchanged.
 */
export function directDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing DATABASE_URL in .env.local / .env");
  const u = new URL(url);
  u.hostname = u.hostname.replace("-pooler.", ".");
  return u.toString();
}

/** Host only (no credentials), to print which database a script is about to change. */
export function databaseHost(url = process.env.DATABASE_URL ?? ""): string {
  try {
    return new URL(url).hostname || "?";
  } catch {
    return "?";
  }
}
