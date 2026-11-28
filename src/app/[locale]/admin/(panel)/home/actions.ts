"use server";

import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { adminAction, UserError } from "@/lib/action";
import { invalidate } from "@/lib/cache";
import { HomeInputError, HomeSchema, toHomeValues } from "./schema";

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

  // The announcement bar is on every page; the rest is the home page.
  invalidate("settings");
  revalidatePath("/", "layout");
});
