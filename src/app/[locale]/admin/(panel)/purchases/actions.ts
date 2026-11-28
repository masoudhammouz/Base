"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { moveStock } from "@/lib/inventory";
import { notifyBackInStock } from "@/lib/back-in-stock";
import { money } from "@/lib/utils";

const PurchaseSchema = z.object({
  supplierId: z.number().int().nullable(),
  reference: z.string().trim().max(80),
  purchasedAt: z.string().trim(),
  note: z.string().trim().max(1000),
  items: z
    .array(
      z.object({
        variantId: z.number().int(),
        quantity: z.number().int().min(1).max(100000),
        unitCost: z.number().min(0).max(1_000_000),
      }),
    )
    .min(1)
    .max(500),
});

export type PurchaseInput = z.infer<typeof PurchaseSchema>;

export async function createPurchase(input: PurchaseInput, locale: string): Promise<{ error?: string }> {
  const user = await requireUser("staff");
  const parsed = PurchaseSchema.safeParse(input);
  if (!parsed.success) return { error: "بيانات غير صحيحة / Invalid data" };
  const d = parsed.data;

  const total = d.items.reduce((s, i) => s + i.quantity * i.unitCost, 0);
  const date = d.purchasedAt ? new Date(d.purchasedAt) : new Date();

  const before = await db.query.productVariants.findMany({
    where: (v, { inArray }) => inArray(v.id, d.items.map((i) => i.variantId)),
    columns: { id: true, stockQuantity: true },
  });
  const wasOut = new Set(before.filter((v) => v.stockQuantity === 0).map((v) => v.id));

  const id = await db.transaction(async (tx) => {
    const [p] = await tx
      .insert(schema.purchases)
      .values({
        supplierId: d.supplierId,
        reference: d.reference || null,
        purchasedAt: Number.isNaN(date.getTime()) ? new Date() : date,
        note: d.note || null,
        total: money(total),
        userId: user.id,
      })
      .returning({ id: schema.purchases.id });
    for (const it of d.items) {
      await tx.insert(schema.purchaseItems).values({ purchaseId: p.id, variantId: it.variantId, quantity: it.quantity, unitCost: money(it.unitCost) });
      await moveStock(tx, {
        variantId: it.variantId,
        delta: it.quantity,
        type: "purchase",
        unitCost: money(it.unitCost),
        supplierId: d.supplierId,
        note: d.reference ? `#${d.reference}` : null,
        userId: user.id,
      });
    }
    return p.id;
  });

  await notifyBackInStock(d.items.map((i) => i.variantId).filter((vid) => wasOut.has(vid)));
  invalidate("catalog");
  redirect(`/${locale === "en" ? "en" : "ar"}/admin/purchases/${id}`);
}
