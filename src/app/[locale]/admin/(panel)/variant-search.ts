"use server";

import { and, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { variantLabels, variantPrice } from "@/lib/variants";

export type VariantHit = {
  id: number;
  sku: string;
  productId: number;
  nameAr: string;
  nameEn: string;
  labelAr: string;
  labelEn: string;
  stock: number;
  price: string;
  cost: string | null;
  image: string | null;
};

/** Search sellable variants by product name or SKU (admin pickers). */
export async function searchVariants(q: string): Promise<VariantHit[]> {
  await requireUser("staff");
  const term = q.trim();
  if (term.length < 1) return [];
  const p = schema.products;
  const v = schema.productVariants;
  const ids = await db
    .select({ id: v.id })
    .from(v)
    .innerJoin(p, eq(p.id, v.productId))
    .where(and(eq(v.isActive, true), or(ilike(p.nameAr, `%${term}%`), ilike(p.nameEn, `%${term}%`), ilike(v.sku, `%${term}%`))))
    .orderBy(sql`${p.nameEn}`, v.id)
    .limit(25);
  if (!ids.length) return [];

  const variants = await db.query.productVariants.findMany({
    where: (vv, { inArray }) => inArray(vv.id, ids.map((i) => i.id)),
    with: {
      product: { with: { images: { limit: 1, orderBy: (i, { asc }) => [asc(i.sortOrder)] } } },
      options: { with: { value: { with: { attribute: true } } } },
    },
  });
  return variants.map((vv) => {
    const l = variantLabels(vv.options);
    return {
      id: vv.id,
      sku: vv.sku,
      productId: vv.productId,
      nameAr: vv.product.nameAr,
      nameEn: vv.product.nameEn,
      labelAr: l.ar,
      labelEn: l.en,
      stock: vv.stockQuantity,
      price: variantPrice(vv, vv.product),
      cost: vv.costPrice ?? vv.product.costPrice,
      image: vv.product.images[0]?.url ?? null,
    };
  });
}
