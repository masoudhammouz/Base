import "server-only";
import { headers } from "next/headers";
import { and, eq, gt, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Rate limiting stored in the database, so it holds across all serverless
 * instances (an in-memory counter is per instance and resets on cold starts).
 * If the database call itself fails, the request is allowed (fail open): a
 * hiccup here must never block checkout or login on its own.
 */

const T = schema.rateLimits;

/** Client IP (Vercel sets x-forwarded-for; the first entry is the client). */
export async function clientIp() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

function cut(key: string) {
  return key.slice(0, 255);
}

/** Counts one hit for `key`; true when this hit is over `max` in the window. */
export async function hitLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  const secs = Math.max(1, Math.ceil(windowMs / 1000));
  try {
    const [row] = await db
      .insert(T)
      .values({ key: cut(key), count: 1, resetAt: sql`now() + ${secs}::int * interval '1 second'` })
      .onConflictDoUpdate({
        target: T.key,
        set: {
          count: sql`case when ${T.resetAt} <= now() then 1 else ${T.count} + 1 end`,
          resetAt: sql`case when ${T.resetAt} <= now() then excluded.reset_at else ${T.resetAt} end`,
        },
      })
      .returning({ count: T.count });
    if (Math.random() < 0.02) await db.delete(T).where(sql`${T.resetAt} < now() - interval '1 day'`);
    return row.count > max;
  } catch (e) {
    console.error("[rate-limit] hit failed", e);
    return false;
  }
}

/** True when `key` already has `max` or more hits in its current window (doesn't count a hit). */
export async function isLimited(key: string, max: number): Promise<boolean> {
  try {
    const [row] = await db
      .select({ key: T.key })
      .from(T)
      .where(and(eq(T.key, cut(key)), gte(T.count, max), gt(T.resetAt, sql`now()`)));
    return Boolean(row);
  } catch (e) {
    console.error("[rate-limit] check failed", e);
    return false;
  }
}

/** Forget `key` (e.g. after a successful login). */
export async function clearLimit(key: string) {
  try {
    await db.delete(T).where(eq(T.key, cut(key)));
  } catch (e) {
    console.error("[rate-limit] clear failed", e);
  }
}
