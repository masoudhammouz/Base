"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { adminAction, UserError } from "@/lib/action";
import { invalidate } from "@/lib/cache";
import { moveStock, OutOfStockError } from "@/lib/inventory";
import { notifyBackInStock } from "@/lib/back-in-stock";

const AdjustSchema = z.object({
  variantId: z.coerce.number().int(),
  mode: z.enum(["add", "remove", "set"]),
  quantity: z.coerce.number().int().min(0).max(100000),
  reason: z.string().trim().min(2, "اكتب السبب / Reason required").max(300),
});

export const adjustStock = adminAction("staff", AdjustSchema, async (d, user) => {
  const before = await db.query.productVariants.findFirst({ where: (v, { eq }) => eq(v.id, d.variantId) });
  if (!before) throw new UserError("Not found");
  const delta = d.mode === "add" ? d.quantity : d.mode === "remove" ? -d.quantity : d.quantity - before.stockQuantity;
  if (delta === 0) throw new UserError("ما في تغيير / No change");
  try {
    await db.transaction((tx) => moveStock(tx, { variantId: d.variantId, delta, type: "adjustment", note: d.reason, userId: user.id }));
  } catch (e) {
    if (e instanceof OutOfStockError) throw new UserError(`الكمية الموجودة ${e.available} بس / Only ${e.available} in stock`);
    throw e;
  }
  if (before.stockQuantity === 0 && before.stockQuantity + delta > 0) await notifyBackInStock([d.variantId]);
  invalidate("catalog");
  revalidatePath("/[locale]/admin/(panel)/inventory/[id]", "page");
});
