import "server-only";
import { unstable_cache } from "next/cache";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { CACHE_VERSION, TAGS } from "./cache";

/**
 * Cities used in past orders, per shipping zone, most used first (the
 * checkout's city datalist). Only city names — nothing about the customers.
 * Refreshed hourly; new cities show up on the next refresh.
 */
export const getCitySuggestions = unstable_cache(
  async (): Promise<Record<number, string[]>> => {
    const o = schema.orders;
    const rows = await db
      .select({ zone: o.shippingZoneId, city: sql<string>`min(btrim(${o.city}))`, n: sql<number>`count(*)::int` })
      .from(o)
      .where(sql`${o.shippingZoneId} is not null and length(btrim(coalesce(${o.city}, ''))) >= 2`)
      .groupBy(o.shippingZoneId, sql`lower(btrim(${o.city}))`)
      .orderBy(sql`count(*) desc`)
      .limit(2000);
    const out: Record<number, string[]> = {};
    for (const r of rows) {
      const list = (out[r.zone!] ??= []);
      if (list.length < 60) list.push(r.city);
    }
    return out;
  },
  ["city-suggestions", CACHE_VERSION],
  { tags: [TAGS.zones], revalidate: 3600 },
);
