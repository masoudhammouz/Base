import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { CACHE_VERSION, TAGS } from "@/lib/cache";
import { bostaEnabled } from "./client";

/**
 * Bosta checkout: one searchable "Full address" list of Bosta sub-areas instead
 * of zone + city + neighbourhood. On only when Bosta is configured AND at least
 * one active sub-area belongs to an area that has an active delivery zone
 * (otherwise checkout stays the old form). Sub-areas of areas without a zone
 * are not offered.
 */

export const BOSTA_TAG = "bosta";

/** Call after a sync or a zone assignment so checkout shows the new list at once. */
export function invalidateBosta() {
  try {
    revalidateTag(BOSTA_TAG, { expire: 0 });
  } catch {
    // Outside a request — nothing cached to clear.
  }
}

/** One checkout option. City = area name, neighbourhood = sub-area name. */
export type BostaLocation = { id: number; areaId: number; name: string; areaName: string; zoneId: number };

const loadLocations = unstable_cache(
  async (): Promise<BostaLocation[]> => {
    const a = schema.bostaAreas;
    const s = schema.bostaSubAreas;
    const z = schema.shippingZones;
    return db
      .select({ id: s.bostaId, areaId: a.bostaId, name: s.name, areaName: a.name, zoneId: z.id })
      .from(s)
      .innerJoin(a, eq(a.bostaId, s.areaBostaId))
      .innerJoin(z, eq(z.id, a.shippingZoneId))
      .where(and(eq(s.active, true), eq(a.active, true), isNotNull(a.shippingZoneId), eq(z.isActive, true)))
      .orderBy(asc(a.name), asc(s.name));
  },
  ["bosta-checkout-locations", CACHE_VERSION],
  { tags: [BOSTA_TAG, TAGS.zones], revalidate: 3600 },
);

/** The checkout list, or null when Bosta checkout is off (→ the old checkout). */
export async function getBostaCheckoutLocations(): Promise<BostaLocation[] | null> {
  if (!bostaEnabled()) return null;
  const list = await loadLocations();
  return list.length ? list : null;
}

/** Server-side lookup for placeOrder (fresh, not cached): null when not offered. */
export async function resolveBostaCheckoutLocation(subAreaId: number): Promise<BostaLocation | null> {
  const a = schema.bostaAreas;
  const s = schema.bostaSubAreas;
  const z = schema.shippingZones;
  const [row] = await db
    .select({ id: s.bostaId, areaId: a.bostaId, name: s.name, areaName: a.name, zoneId: z.id })
    .from(s)
    .innerJoin(a, eq(a.bostaId, s.areaBostaId))
    .innerJoin(z, eq(z.id, a.shippingZoneId))
    .where(and(eq(s.bostaId, subAreaId), eq(s.active, true), eq(a.active, true), eq(z.isActive, true)))
    .limit(1);
  return row ?? null;
}
