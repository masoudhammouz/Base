import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Settings } from "@/db/schema";
import { CACHE_VERSION, TAGS } from "./cache";

async function loadSettings(): Promise<Settings> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.id, 1) });
  if (row) return row;
  // First run before `npm run setup`: create the row with defaults.
  const [created] = await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await db.query.settings.findFirst({ where: eq(schema.settings.id, 1) }))!;
}

const cachedSettings = unstable_cache(loadSettings, ["settings", CACHE_VERSION], { tags: [TAGS.settings], revalidate: 3600 });

/** Store settings (cached; invalidated when the admin saves settings). */
export const getSettings = cache(async (): Promise<Settings> => cachedSettings());

/** Settings safe to send to the browser (no provider secrets). */
export type PublicSettings = Omit<Settings, "shippingProviderConfig" | "updatedAt">;
export function toPublicSettings(s: Settings): PublicSettings {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { shippingProviderConfig, updatedAt, ...rest } = s;
  return rest;
}
