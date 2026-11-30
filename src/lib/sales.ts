import "server-only";
import { unstable_cache } from "next/cache";
import { and, eq, gt, inArray, isNull, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { db, schema } from "@/db";
import { CACHE_VERSION, TAGS } from "./cache";
import { loadSleeve } from "./sleeve-db";
import { expandWith, ruleFilters, type SaleRule } from "./sale-match";

export { bestSale, covers, discounted, expandWith, tagOf, type AppliedSale, type SaleRule, type SaleSleeve } from "./sale-match";

/**
 * Automatic discounts.
 *
 * - The list of sales that are on and not yet ended is cached for 60s (tags
 *   "sales" + "catalog", so collection/category changes refresh it); whether
 *   each one is running is decided per request against the clock, so a sale
 *   starts and ends exactly on schedule.
 * - What a sale covers: lib/sale-match.ts (categories · collections · products
 *   · sleeve; OR inside a filter, AND between filters).
 * - A product gets the single biggest discount among the sales covering it
 *   (never stacked). Sale price = max(0, round(price − discount)) to the
 *   nearest shekel, applied per variant price.
 * - The same rule exists in JS (bestSale) and SQL (effectivePriceSql); keep
 *   them in sync.
 */

type SaleRow = typeof schema.sales.$inferSelect;
type Cat = { id: number; parentId: number | null };

/** All descendants of the given categories (any depth), including themselves. */
export async function expandCategories(ids: number[]): Promise<number[]> {
  if (!ids.length) return [];
  const all = await db.select({ id: schema.categories.id, parentId: schema.categories.parentId }).from(schema.categories);
  return expandWith(ids, all);
}

/** Product ids per collection, for these collections. */
export async function productsInCollections(collectionIds: number[]): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (!collectionIds.length) return out;
  const rows = await db
    .select({ c: schema.productCollections.collectionId, p: schema.productCollections.productId })
    .from(schema.productCollections)
    .where(inArray(schema.productCollections.collectionId, collectionIds));
  for (const r of rows) out.set(r.c, [...(out.get(r.c) ?? []), r.p]);
  return out;
}

export function toRule(s: SaleRow, cats: Cat[], members: Map<number, number[]>, longSleeveIds: number[]): SaleRule {
  return {
    id: s.id,
    nameAr: s.nameAr,
    nameEn: s.nameEn,
    type: s.type,
    value: Number(s.value),
    badgeAr: s.badgeAr,
    badgeEn: s.badgeEn,
    startsAt: new Date(s.startsAt).getTime(),
    endsAt: s.endsAt ? new Date(s.endsAt).getTime() : null,
    ...ruleFilters(
      s,
      (ids) => expandWith(ids, cats),
      (ids) => ids.flatMap((c) => members.get(c) ?? []),
    ),
    sleeve: s.sleeve === "short" || s.sleeve === "long" ? s.sleeve : null,
    longSleeveIds,
    excludedProductIds: [...s.excludedProductIds].sort((a, b) => a - b),
  };
}

/** Sales that are switched on and not ended (running now or scheduled). */
async function loadSaleRules(): Promise<SaleRule[]> {
  const [rows, cats, sleeve] = await Promise.all([
    db
      .select()
      .from(schema.sales)
      .where(and(eq(schema.sales.isActive, true), or(isNull(schema.sales.endsAt), gt(schema.sales.endsAt, sql`now()`))))
      .orderBy(schema.sales.id),
    db.select({ id: schema.categories.id, parentId: schema.categories.parentId }).from(schema.categories),
    loadSleeve(),
  ]);
  const members = await productsInCollections([...new Set(rows.flatMap((r) => r.collectionIds))]);
  const longIds = sleeve?.long.map((l) => l.id) ?? [];
  return rows.map((r) => toRule(r, cats, members, longIds));
}

const cachedSaleRules = unstable_cache(loadSaleRules, ["sale-rules", CACHE_VERSION], { tags: [TAGS.sales, TAGS.catalog], revalidate: 60 });

export function isRunning(r: { startsAt: number; endsAt: number | null }, now = Date.now()) {
  return r.startsAt <= now && (r.endsAt === null || r.endsAt > now);
}

/** Sales in effect right now (storefront: cached list, live clock). */
export async function getRunningSales(now = Date.now()): Promise<SaleRule[]> {
  return (await cachedSaleRules()).filter((r) => isRunning(r, now));
}

/** Same, without the cache (admin screens). */
export async function getRunningSalesFresh(now = Date.now()): Promise<SaleRule[]> {
  return (await loadSaleRules()).filter((r) => isRunning(r, now));
}

/* ───────────── The rule (SQL) ───────────── */

const ints = (ids: number[]) =>
  sql.join(
    ids.map((i) => sql`${Math.trunc(i)}`),
    sql`, `,
  );

/**
 * SQL condition: does sale `r` cover the product row? (null → covers nothing)
 * `sleeve`: "product" = the product's own price (short sleeve, like covers()
 * without valueIds); "any-variant" = some active variant matches (admin preview).
 */
export function coversSql(
  r: Pick<SaleRule, "categoryIds" | "collectionProductIds" | "productIds" | "sleeve" | "longSleeveIds" | "excludedProductIds">,
  productId: SQLWrapper,
  categoryId: SQLWrapper,
  sleeve: "product" | "any-variant" = "product",
): SQL | null {
  const parts: SQL[] = [];
  // A filter that is used but empty (e.g. a collection without products) covers nothing.
  for (const [ids, col] of [
    [r.categoryIds, categoryId],
    [r.collectionProductIds, productId],
    [r.productIds, productId],
  ] as const) {
    if (!ids) continue;
    if (!ids.length) return null;
    parts.push(sql`${col} in (${ints(ids)})`);
  }
  if (r.excludedProductIds.length) parts.push(sql`${productId} not in (${ints(r.excludedProductIds)})`);
  if (r.sleeve) {
    if (sleeve === "product") {
      if (r.sleeve === "long") return null; // the product's own price is the short-sleeve one
    } else {
      const long = r.longSleeveIds.length
        ? sql`exists (select 1 from ${schema.variantAttributeValues} svav where svav.variant_id = sv.id and svav.attribute_value_id in (${ints(r.longSleeveIds)}))`
        : sql`false`;
      parts.push(sql`exists (select 1 from ${schema.productVariants} sv where sv.product_id = ${productId} and sv.is_active and ${r.sleeve === "long" ? long : sql`not ${long}`})`);
    }
  }
  return parts.length ? sql.join(parts, sql` and `) : sql`true`;
}

/**
 * Price after the best running sale, as a SQL expression on a product row
 * (the product's own price = short sleeve). With no running sales it is just
 * the price column, so plans and indexes stay exactly as before. It's plain
 * arithmetic per row (no subqueries).
 */
export function effectivePriceSql(rules: SaleRule[], price: SQLWrapper, productId: SQLWrapper, categoryId: SQLWrapper): SQL {
  const cases: SQL[] = [];
  for (const r of rules) {
    const cond = coversSql(r, productId, categoryId);
    if (!cond) continue;
    const v = sql`${String(r.value)}::numeric`;
    const after = r.type === "percent" ? sql`${price} - ${price} * ${v} / 100` : sql`${price} - ${v}`;
    cases.push(sql`case when ${cond} then greatest(0, round(${after})) end`);
  }
  if (!cases.length) return sql`${price}`;
  // least() ignores NULLs, and never goes above the regular price.
  return sql`least(${price}, ${sql.join(cases, sql`, `)})`;
}
