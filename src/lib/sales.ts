import "server-only";
import { unstable_cache } from "next/cache";
import { and, eq, gt, isNull, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { db, schema } from "@/db";
import { CACHE_VERSION, TAGS } from "./cache";
import type { SaleTag } from "./sale-badge";

/**
 * Automatic discounts.
 *
 * - The list of sales that are on and not yet ended is cached for 60s (tag
 *   "sales"); whether each one is running is decided per request against the
 *   clock, so a sale starts and ends exactly on schedule.
 * - A product gets the single biggest discount among the sales covering it
 *   (never stacked). Sale price = max(0, round(price − discount)) to the
 *   nearest shekel, applied per variant price.
 * - The same rule exists in JS (bestSale) and SQL (effectivePriceSql); keep
 *   them in sync.
 */
export type SaleRule = SaleTag & {
  startsAt: number; // epoch ms (JSON-safe for the cache)
  endsAt: number | null;
  scope: "all" | "categories" | "products";
  /** For scope = categories: the chosen categories plus all their sub-categories. */
  categoryIds: number[];
  productIds: number[];
  excludedProductIds: number[];
};

type SaleRow = typeof schema.sales.$inferSelect;

/** All descendants of the given categories (any depth), including themselves. */
export async function expandCategories(ids: number[]): Promise<number[]> {
  if (!ids.length) return [];
  const all = await db.select({ id: schema.categories.id, parentId: schema.categories.parentId }).from(schema.categories);
  return expandWith(ids, all);
}

function expandWith(ids: number[], all: { id: number; parentId: number | null }[]) {
  const children = new Map<number, number[]>();
  for (const c of all) if (c.parentId) children.set(c.parentId, [...(children.get(c.parentId) ?? []), c.id]);
  const out = new Set<number>();
  const stack = [...ids];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return [...out].sort((a, b) => a - b);
}

export function toRule(s: SaleRow, cats: { id: number; parentId: number | null }[]): SaleRule {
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
    scope: s.scope,
    categoryIds: s.scope === "categories" ? expandWith(s.categoryIds, cats) : [],
    productIds: s.scope === "products" ? [...s.productIds].sort((a, b) => a - b) : [],
    excludedProductIds: [...s.excludedProductIds].sort((a, b) => a - b),
  };
}

/** Sales that are switched on and not ended (running now or scheduled). */
async function loadSaleRules(): Promise<SaleRule[]> {
  const [rows, cats] = await Promise.all([
    db
      .select()
      .from(schema.sales)
      .where(and(eq(schema.sales.isActive, true), or(isNull(schema.sales.endsAt), gt(schema.sales.endsAt, sql`now()`))))
      .orderBy(schema.sales.id),
    db.select({ id: schema.categories.id, parentId: schema.categories.parentId }).from(schema.categories),
  ]);
  return rows.map((r) => toRule(r, cats));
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

/* ───────────── The rule (JS) ───────────── */

export function covers(r: SaleRule, productId: number, categoryId: number | null) {
  if (r.excludedProductIds.includes(productId)) return false;
  if (r.scope === "all") return true;
  if (r.scope === "categories") return categoryId !== null && r.categoryIds.includes(categoryId);
  return r.productIds.includes(productId);
}

/** Sale price of one unit; mirrors the SQL expression (round half up to whole shekels). */
export function discounted(price: number, r: { type: "percent" | "fixed"; value: number }) {
  const off = r.type === "percent" ? (price * r.value) / 100 : r.value;
  return Math.max(0, Math.round(price - off + 1e-9));
}

export type AppliedSale = { price: number; sale: SaleTag };

/** The biggest discount for this product at this price, or null (also when it wouldn't lower the price). */
export function bestSale(rules: SaleRule[], productId: number, categoryId: number | null, price: number): AppliedSale | null {
  let best: AppliedSale | null = null;
  for (const r of rules) {
    if (!covers(r, productId, categoryId)) continue;
    const p = discounted(price, r);
    if (p < price && (!best || p < best.price)) best = { price: p, sale: tagOf(r) };
  }
  return best;
}

export function tagOf(r: SaleRule): SaleTag {
  return { id: r.id, nameAr: r.nameAr, nameEn: r.nameEn, type: r.type, value: r.value, badgeAr: r.badgeAr, badgeEn: r.badgeEn };
}

/* ───────────── The rule (SQL) ───────────── */

const ints = (ids: number[]) =>
  sql.join(
    ids.map((i) => sql`${Math.trunc(i)}`),
    sql`, `,
  );

/** SQL condition: does sale `r` cover the product row? (null → covers nothing) */
export function coversSql(
  r: Pick<SaleRule, "scope" | "categoryIds" | "productIds" | "excludedProductIds">,
  productId: SQLWrapper,
  categoryId: SQLWrapper,
): SQL | null {
  const parts: SQL[] = [];
  if (r.scope === "categories") {
    if (!r.categoryIds.length) return null;
    parts.push(sql`${categoryId} in (${ints(r.categoryIds)})`);
  } else if (r.scope === "products") {
    if (!r.productIds.length) return null;
    parts.push(sql`${productId} in (${ints(r.productIds)})`);
  }
  if (r.excludedProductIds.length) parts.push(sql`${productId} not in (${ints(r.excludedProductIds)})`);
  return parts.length ? sql.join(parts, sql` and `) : sql`true`;
}

/**
 * Price after the best running sale, as a SQL expression on a product row.
 * With no running sales it is just the price column, so plans and indexes
 * stay exactly as before. It's plain arithmetic per row (no subqueries).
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
