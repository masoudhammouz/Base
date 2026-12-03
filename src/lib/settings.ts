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

/** Link-preview text set in admin → Settings (all null when unset). */
export type ShareSettings = { titleAr: string | null; titleEn: string | null; descriptionAr: string | null; descriptionEn: string | null; updatedAt: number };
const NO_SHARE: ShareSettings = { titleAr: null, titleEn: null, descriptionAr: null, descriptionEn: null, updatedAt: 0 };

async function loadShareSettings(): Promise<ShareSettings> {
  const row = await db.query.shareSettings.findFirst({ where: eq(schema.shareSettings.id, 1) });
  if (!row) return NO_SHARE;
  return { titleAr: row.titleAr, titleEn: row.titleEn, descriptionAr: row.descriptionAr, descriptionEn: row.descriptionEn, updatedAt: new Date(row.updatedAt).getTime() };
}

const cachedShareSettings = unstable_cache(loadShareSettings, ["share-settings", CACHE_VERSION], { tags: [TAGS.settings], revalidate: 3600 });

/** Link-preview settings (cached with the settings tag). Never throws: a failure is not cached. */
export const getShareSettings = cache(async (): Promise<ShareSettings> => {
  try {
    return await cachedShareSettings();
  } catch (e) {
    // Table not migrated yet (code deployed first): link previews use the store name / tagline.
    console.error("share settings unavailable", e);
    return NO_SHARE;
  }
});
