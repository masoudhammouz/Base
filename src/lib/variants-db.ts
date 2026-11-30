import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Create one variant with these attribute values (the normal variant flow:
 * SKU "P<product>-<VALUE>-<VALUE>", stock 0). Values in attribute order.
 */
export async function insertVariant(tx: Tx, productId: number, values: { id: number; valueEn: string }[]): Promise<number> {
  const code = values.map((v) => v.valueEn.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6)).join("-");
  const base = `P${productId}-${code}`;
  let sku = base;
  // Values can share their first 6 letters ("LAMINE…"): number the clashes.
  for (let i = 2; await tx.query.productVariants.findFirst({ where: eq(schema.productVariants.sku, sku), columns: { id: true } }); i++) {
    sku = i < 100 ? `${base}-${i}` : `${base}-${Date.now().toString(36).toUpperCase()}`;
  }
  const [variant] = await tx.insert(schema.productVariants).values({ productId, sku }).returning({ id: schema.productVariants.id });
  await tx.insert(schema.variantAttributeValues).values(values.map((v) => ({ variantId: variant.id, attributeValueId: v.id })));
  return variant.id;
}
