/**
 * Which products / variants a sale covers, and the price after the best sale.
 * Pure (no DB): unit-tested in sale-match.test.ts; lib/sales.ts loads the rules.
 *
 * A sale has up to three filters — categories (sub-categories included),
 * collections, specific products — plus an optional sleeve filter:
 *   - inside one filter any match counts (OR);
 *   - every filter that is set must match (AND);
 *   - no filter set = the whole store;
 *   - excluded products never match.
 * Sleeve is per variant: a variant without a sleeve value is short sleeve.
 * Product-level prices (cards, listing sort/filter) are the default variant's,
 * i.e. short sleeve.
 */
import type { SaleTag } from "./sale-badge";

export type SaleSleeve = "short" | "long";

export type SaleRule = SaleTag & {
  startsAt: number; // epoch ms (JSON-safe for the cache)
  endsAt: number | null;
  /** Categories plus all their sub-categories; null = filter not used. */
  categoryIds: number[] | null;
  /** Products in the chosen collections; null = filter not used. */
  collectionProductIds: number[] | null;
  /** Chosen products; null = filter not used. */
  productIds: number[] | null;
  /** null = both sleeves. */
  sleeve: SaleSleeve | null;
  /** The store's long-sleeve attribute value ids ([] when the store has no sleeve attribute). */
  longSleeveIds: number[];
  excludedProductIds: number[];
};

/** What is being priced: a product, or one variant of it (its attribute value ids). */
export type SaleTarget = { productId: number; categoryId: number | null; valueIds?: number[] };

/** Saved filter lists → rule filters (empty list = not used). */
export function ruleFilters(s: { categoryIds: number[]; collectionIds: number[]; productIds: number[] }, expandCats: (ids: number[]) => number[], productsIn: (collectionIds: number[]) => number[]) {
  const sorted = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b);
  return {
    categoryIds: s.categoryIds.length ? expandCats(s.categoryIds) : null,
    collectionProductIds: s.collectionIds.length ? sorted(productsIn(s.collectionIds)) : null,
    productIds: s.productIds.length ? sorted(s.productIds) : null,
  };
}

/** All descendants of the given categories (any depth), including themselves. */
export function expandWith(ids: number[], all: { id: number; parentId: number | null }[]) {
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

export function isLongSleeve(valueIds: number[] | undefined, longSleeveIds: number[]) {
  return !!valueIds?.some((id) => longSleeveIds.includes(id));
}

export function covers(r: Omit<SaleRule, keyof SaleTag | "startsAt" | "endsAt">, t: SaleTarget): boolean {
  if (r.excludedProductIds.includes(t.productId)) return false;
  if (r.categoryIds && !(t.categoryId !== null && r.categoryIds.includes(t.categoryId))) return false;
  if (r.collectionProductIds && !r.collectionProductIds.includes(t.productId)) return false;
  if (r.productIds && !r.productIds.includes(t.productId)) return false;
  if (r.sleeve && (r.sleeve === "long") !== isLongSleeve(t.valueIds, r.longSleeveIds)) return false;
  return true;
}

/** Sale price of one unit; mirrors the SQL expression (round half up to whole shekels). */
export function discounted(price: number, r: { type: "percent" | "fixed"; value: number }) {
  const off = r.type === "percent" ? (price * r.value) / 100 : r.value;
  return Math.max(0, Math.round(price - off + 1e-9));
}

export type AppliedSale = { price: number; sale: SaleTag };

export function tagOf(r: SaleRule): SaleTag {
  return { id: r.id, nameAr: r.nameAr, nameEn: r.nameEn, type: r.type, value: r.value, badgeAr: r.badgeAr, badgeEn: r.badgeEn };
}

/**
 * The biggest discount for this product (or variant: pass its value ids) at
 * this price, or null (also when it wouldn't lower the price). Never stacked.
 */
export function bestSale(rules: SaleRule[], productId: number, categoryId: number | null, price: number, valueIds?: number[]): AppliedSale | null {
  let best: AppliedSale | null = null;
  for (const r of rules) {
    if (!covers(r, { productId, categoryId, valueIds })) continue;
    const p = discounted(price, r);
    if (p < price && (!best || p < best.price)) best = { price: p, sale: tagOf(r) };
  }
  return best;
}
