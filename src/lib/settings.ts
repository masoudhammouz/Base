import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Settings } from "@/db/schema";

/** Store settings for the current request (one DB hit per request). */
export const getSettings = cache(async (): Promise<Settings> => {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.id, 1) });
  if (row) return row;
  // First run before `npm run setup`: create the row with defaults.
  const [created] = await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await db.query.settings.findFirst({ where: eq(schema.settings.id, 1) }))!;
});

/** Settings safe to send to the browser (no provider secrets). */
export type PublicSettings = Omit<Settings, "shippingProviderConfig">;
export function toPublicSettings(s: Settings): PublicSettings {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { shippingProviderConfig, ...rest } = s;
  return rest;
}
