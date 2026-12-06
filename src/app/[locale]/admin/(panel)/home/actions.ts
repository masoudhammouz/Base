"use server";

import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { adminAction, UserError } from "@/lib/action";
import { invalidate } from "@/lib/cache";
import { HomeInputError, HomeSchema, toHomeValues, toSaleCampaignValues } from "./schema";

/** Admin → Home page. adminAction checks requireUser("admin") and validates with zod. */
export const saveHomeContent = adminAction("admin", HomeSchema, async (d) => {
  let values: ReturnType<typeof toHomeValues>;
  try {
    values = toHomeValues(d);
  } catch (e) {
    if (e instanceof HomeInputError) throw new UserError(e.message);
    throw e;
  }
  await db
    .insert(schema.settings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: schema.settings.id, set: values });

  // Sale campaign: a side table (src/db/schema.ts saleCampaign).
  const sale = toSaleCampaignValues(d);
  try {
    await db.insert(schema.saleCampaign).values({ id: 1, ...sale }).onConflictDoUpdate({ target: schema.saleCampaign.id, set: sale });
  } catch (e) {
    // Table not migrated yet: the rest is saved; only report it when something other than the defaults was entered.
    console.error("saveHomeContent: sale campaign failed", e);
    const { enabled, ...texts } = sale;
    if (!enabled || Object.values(texts).some(Boolean)) {
      invalidate("settings");
      throw new UserError("ما انحفظت إعدادات العروض، جرّب كمان مرة / Sale campaign settings were not saved, please try again");
    }
  }

  // The announcement bar is on every page; the rest is the home page.
  invalidate("settings");
  revalidatePath("/", "layout");
});
