import "server-only";
import { notInArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getAreas, getSubAreas } from "./client";

/**
 * Fetch Bosta areas + sub-areas and upsert them. Rows Bosta no longer lists are
 * marked inactive (never deleted), so saved city links keep working.
 */
export async function syncBostaAreas(): Promise<{ areas: number; subAreas: number }> {
  const [areas, subAreas] = await Promise.all([getAreas(), getSubAreas()]);
  const now = new Date();

  await db.transaction(async (tx) => {
    for (let i = 0; i < areas.length; i += 500) {
      const chunk = areas.slice(i, i + 500);
      await tx
        .insert(schema.bostaAreas)
        .values(chunk.map((a) => ({ bostaId: a.id, name: a.name.slice(0, 200), code: a.code?.slice(0, 60) ?? null, active: true, raw: a.raw, syncedAt: now })))
        .onConflictDoUpdate({
          target: schema.bostaAreas.bostaId,
          set: { name: sql`excluded.name`, code: sql`excluded.code`, active: true, raw: sql`excluded.raw`, syncedAt: now },
        });
    }
    for (let i = 0; i < subAreas.length; i += 500) {
      const chunk = subAreas.slice(i, i + 500);
      await tx
        .insert(schema.bostaSubAreas)
        .values(
          chunk.map((s) => ({ bostaId: s.id, areaBostaId: s.areaId, name: s.name.slice(0, 200), code: s.code?.slice(0, 60) ?? null, active: true, raw: s.raw, syncedAt: now })),
        )
        .onConflictDoUpdate({
          target: schema.bostaSubAreas.bostaId,
          set: { areaBostaId: sql`excluded.area_bosta_id`, name: sql`excluded.name`, code: sql`excluded.code`, active: true, raw: sql`excluded.raw`, syncedAt: now },
        });
    }
    // Only deactivate when Bosta actually returned a list (an empty answer never wipes everything).
    if (areas.length) await tx.update(schema.bostaAreas).set({ active: false }).where(notInArray(schema.bostaAreas.bostaId, areas.map((a) => a.id)));
    if (subAreas.length)
      await tx.update(schema.bostaSubAreas).set({ active: false }).where(notInArray(schema.bostaSubAreas.bostaId, subAreas.map((s) => s.id)));
  });

  return { areas: areas.length, subAreas: subAreas.length };
}
