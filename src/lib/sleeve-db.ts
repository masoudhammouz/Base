import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { insertVariant } from "@/lib/variants-db";
import { SLEEVE_ATTR } from "@/lib/sleeve";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Q = typeof db | Tx;

export type SleeveValue = { id: number; valueAr: string; valueEn: string; colorHex: string | null; sortOrder: number };
/** The sleeve attribute: `short` = its first value (the default), `long` = the others. */
export type Sleeve = { attributeId: number; nameAr: string; nameEn: string; short: SleeveValue; long: SleeveValue[] };

export const SLEEVE_NAMES = {
  attribute: { nameAr: "الكم", nameEn: "Sleeve" },
  short: { valueAr: "نص كم", valueEn: "Short sleeve" },
  long: { valueAr: "كم طويل", valueEn: "Long sleeve" },
};

/** The sleeve attribute, or null when it doesn't exist (or has fewer than 2 values). */
export async function loadSleeve(q: Q = db): Promise<Sleeve | null> {
  const a = await q.query.attributes.findFirst({
    where: eq(schema.attributes.code, SLEEVE_ATTR),
    with: { values: { orderBy: (v, { asc }) => [asc(v.sortOrder), asc(v.id)] } },
  });
  if (!a || a.values.length < 2) return null;
  const [short, ...long] = a.values;
  return { attributeId: a.id, nameAr: a.nameAr, nameEn: a.nameEn, short, long };
}

/** What ensureSleeve() would create (for dry runs). */
export async function planSleeve(q: Q = db) {
  const a = await q.query.attributes.findFirst({ where: eq(schema.attributes.code, SLEEVE_ATTR), with: { values: true } });
  const [{ maxSort }] = await q.select({ maxSort: sql<number>`coalesce(max(${schema.attributes.sortOrder}), 0)::int` }).from(schema.attributes);
  return {
    attribute: a ? null : { code: SLEEVE_ATTR, ...SLEEVE_NAMES.attribute, sortOrder: maxSort + 1 },
    values: !a || a.values.length === 0 ? [SLEEVE_NAMES.short, SLEEVE_NAMES.long] : a.values.length === 1 ? [SLEEVE_NAMES.long] : [],
  };
}

/** Create the sleeve attribute (after the existing ones) with «نص كم» / «كم طويل», if missing. Idempotent. */
export async function ensureSleeve(tx: Tx): Promise<Sleeve> {
  const plan = await planSleeve(tx);
  let attributeId: number;
  if (plan.attribute) {
    const [row] = await tx.insert(schema.attributes).values({ ...plan.attribute, type: "select" }).returning({ id: schema.attributes.id });
    attributeId = row.id;
  } else {
    attributeId = (await tx.query.attributes.findFirst({ where: eq(schema.attributes.code, SLEEVE_ATTR), columns: { id: true } }))!.id;
  }
  if (plan.values.length) {
    const [{ maxSort }] = await tx
      .select({ maxSort: sql<number>`coalesce(max(${schema.attributeValues.sortOrder}), -1)::int` })
      .from(schema.attributeValues)
      .where(eq(schema.attributeValues.attributeId, attributeId));
    await tx.insert(schema.attributeValues).values(plan.values.map((v, i) => ({ attributeId, ...v, sortOrder: maxSort + 1 + i })));
  }
  return (await loadSleeve(tx))!;
}

async function productVariants(tx: Tx, productId: number) {
  return tx.query.productVariants.findMany({
    where: eq(schema.productVariants.productId, productId),
    orderBy: (v, { asc }) => [asc(v.id)],
    with: { options: { with: { value: { with: { attribute: true } } } } },
  });
}

/**
 * «أضف نسخة كم طويل»: tag every variant without a sleeve value as short
 * sleeve, then create the matching long-sleeve variant of each one (same
 * players × sizes…, stock 0). Idempotent: running it again changes nothing.
 */
export async function addLongSleeve(tx: Tx, productId: number) {
  const sleeve = await ensureSleeve(tx);
  const sleeveIds = new Set([sleeve.short.id, ...sleeve.long.map((l) => l.id)]);
  const long = sleeve.long[0];
  const variants = await productVariants(tx, productId);

  const untagged = variants.filter((v) => !v.options.some((o) => sleeveIds.has(o.attributeValueId)));
  if (untagged.length) await tx.insert(schema.variantAttributeValues).values(untagged.map((v) => ({ variantId: v.id, attributeValueId: sleeve.short.id })));

  const longIds = new Set(sleeve.long.map((l) => l.id));
  const isLong = (v: (typeof variants)[number]) => v.options.some((o) => longIds.has(o.attributeValueId));
  // A variant's identity without its sleeve: "player 7 + size L".
  const key = (v: (typeof variants)[number]) =>
    v.options
      .map((o) => o.attributeValueId)
      .filter((id) => !sleeveIds.has(id))
      .sort((a, b) => a - b)
      .join(",");
  const existing = new Set(variants.filter(isLong).map(key));
  let created = 0;
  for (const v of variants) {
    if (!v.isActive || isLong(v)) continue; // hidden variants get no long twin
    const others = v.options.filter((o) => !sleeveIds.has(o.attributeValueId));
    const k = key(v);
    if (existing.has(k)) continue;
    existing.add(k);
    const values = [
      ...others.map((o) => ({ id: o.attributeValueId, valueEn: o.value.valueEn, sort: o.value.attribute.sortOrder })),
      { id: long.id, valueEn: long.valueEn, sort: Number.MAX_SAFE_INTEGER },
    ].sort((a, b) => a.sort - b.sort);
    await insertVariant(tx, productId, values);
    created++;
  }
  return { tagged: untagged.length, created };
}

/** Can the long-sleeve version still be removed? Only while its variants have no stock, orders or purchases. */
export async function longSleeveStatus(q: Q, productId: number, sleeve: Sleeve | null) {
  if (!sleeve) return { count: 0, stock: 0, orders: 0, purchases: 0, ids: [] as number[] };
  const longIds = sleeve.long.map((l) => l.id);
  const rows = await q
    .selectDistinct({ id: schema.productVariants.id, stock: schema.productVariants.stockQuantity })
    .from(schema.productVariants)
    .innerJoin(schema.variantAttributeValues, eq(schema.variantAttributeValues.variantId, schema.productVariants.id))
    .where(and(eq(schema.productVariants.productId, productId), inArray(schema.variantAttributeValues.attributeValueId, longIds)));
  const ids = rows.map((r) => r.id);
  if (!ids.length) return { count: 0, stock: 0, orders: 0, purchases: 0, ids };
  const [[{ orders }], [{ purchases }]] = await Promise.all([
    q.select({ orders: sql<number>`count(*)::int` }).from(schema.orderItems).where(inArray(schema.orderItems.variantId, ids)),
    q.select({ purchases: sql<number>`count(*)::int` }).from(schema.purchaseItems).where(inArray(schema.purchaseItems.variantId, ids)),
  ]);
  return { count: ids.length, stock: rows.reduce((s, r) => s + r.stock, 0), orders, purchases, ids };
}

/**
 * Undo «أضف نسخة كم طويل»: delete the long-sleeve variants and the short-sleeve
 * tags — only while the long ones have no stock, orders or purchases.
 */
export async function removeLongSleeve(tx: Tx, productId: number): Promise<{ ok: true; removed: number } | { ok: false; reason: "stock" | "orders" | "purchases" }> {
  const sleeve = await loadSleeve(tx);
  const st = await longSleeveStatus(tx, productId, sleeve);
  if (!sleeve || !st.count) return { ok: true, removed: 0 };
  if (st.stock > 0) return { ok: false, reason: "stock" };
  if (st.orders > 0) return { ok: false, reason: "orders" };
  if (st.purchases > 0) return { ok: false, reason: "purchases" };
  await tx.delete(schema.productVariants).where(inArray(schema.productVariants.id, st.ids));
  const ids = (await tx.select({ id: schema.productVariants.id }).from(schema.productVariants).where(eq(schema.productVariants.productId, productId))).map((r) => r.id);
  if (ids.length) {
    await tx
      .delete(schema.variantAttributeValues)
      .where(and(inArray(schema.variantAttributeValues.variantId, ids), eq(schema.variantAttributeValues.attributeValueId, sleeve.short.id)));
  }
  return { ok: true, removed: st.count };
}
