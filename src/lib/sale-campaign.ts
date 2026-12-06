import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { CategorySale, HomeSaleCampaign } from "@/core/custom-types";
import { CACHE_VERSION, TAGS } from "./cache";
import { effectivePriceSql, getRunningSales, type SaleRule } from "./sales";
import { tr } from "./t";

/**
 * Home sale campaign: sale badge / "from" price on the home category cards and
 * the campaign banner (admin → Home page). "On sale" is exactly the /sale page
 * rule: price after the running automatic sales < regular price
 * (effectivePriceSql, lib/sales.ts). A manual compare-at price doesn't count.
 */

export type SaleCampaignSettings = {
  enabled: boolean;
  nameAr: string | null;
  nameEn: string | null;
  nameHe: string | null;
  subtitleAr: string | null;
  subtitleEn: string | null;
  subtitleHe: string | null;
};

const DEFAULTS: SaleCampaignSettings = { enabled: true, nameAr: null, nameEn: null, nameHe: null, subtitleAr: null, subtitleEn: null, subtitleHe: null };

async function loadSaleCampaignSettings(): Promise<SaleCampaignSettings> {
  const row = await db.query.saleCampaign.findFirst({ where: eq(schema.saleCampaign.id, 1) });
  if (!row) return DEFAULTS;
  const { enabled, nameAr, nameEn, nameHe, subtitleAr, subtitleEn, subtitleHe } = row;
  return { enabled, nameAr, nameEn, nameHe, subtitleAr, subtitleEn, subtitleHe };
}

const cachedSaleCampaignSettings = unstable_cache(loadSaleCampaignSettings, ["sale-campaign", CACHE_VERSION], { tags: [TAGS.settings], revalidate: 3600 });

/** Admin settings (cached with the settings tag). Never throws: before the migration → defaults (on, default name). */
export const getSaleCampaignSettings = cache(async (): Promise<SaleCampaignSettings> => {
  try {
    return await cachedSaleCampaignSettings();
  } catch (e) {
    console.error("sale campaign settings unavailable", e);
    return DEFAULTS;
  }
});

type SaleRow = { categoryId: number | null; parentId: number | null; categoryActive: boolean | null; price: string; salePrice: string };

/**
 * Published products on sale right now (one query). `rules` is part of the cache
 * key (like listProducts), so a sale starting/ending is never served stale;
 * price edits refresh it through the catalog tag.
 */
async function _onSaleProducts(rules: SaleRule[]): Promise<SaleRow[]> {
  if (!rules.length) return [];
  const p = schema.products;
  const c = schema.categories;
  const price = effectivePriceSql(rules, p.price, p.id, p.categoryId);
  return db
    .select({ categoryId: p.categoryId, parentId: c.parentId, categoryActive: c.isActive, price: p.price, salePrice: sql<string>`(${price})::text` })
    .from(p)
    .leftJoin(c, eq(c.id, p.categoryId))
    .where(and(eq(p.status, "active"), sql`${price} < ${p.price}`));
}

const cachedOnSaleProducts = unstable_cache(_onSaleProducts, ["on-sale-products", CACHE_VERSION], { tags: [TAGS.catalog], revalidate: 600 });

/** Whole percent off, rounded down (never overstated), at least 1. */
const percentOff = (price: number, sale: number) => Math.max(1, Math.floor(((price - sale) * 100) / price + 1e-9));

/**
 * What the home cards and banner show, or null (switched off, or nothing on sale).
 * Per category: its products + those of its active sub-categories (the same
 * grouping as CategoryNode.productCount).
 */
export async function getHomeSaleCampaign(locale: string): Promise<HomeSaleCampaign | null> {
  const s = await getSaleCampaignSettings();
  if (!s.enabled) return null;
  const rows = await cachedOnSaleProducts(await getRunningSales());
  if (!rows.length) return null;

  const t = tr(locale);
  const acc = new Map<number, { min: number; regular: number; max: number; discounts: Set<number>; count: number }>();
  for (const r of rows) {
    if (r.categoryId == null) continue;
    const price = Number(r.price);
    const sale = Number(r.salePrice);
    const off = percentOff(price, sale);
    const ids = r.categoryActive && r.parentId != null ? [r.categoryId, r.parentId] : [r.categoryId];
    for (const id of ids) {
      const a = acc.get(id);
      if (!a) {
        acc.set(id, { min: sale, regular: price, max: off, discounts: new Set([off]), count: 1 });
        continue;
      }
      // Lowest sale price; on a tie, the lower regular price (never overstate the saving).
      if (sale < a.min || (sale === a.min && price < a.regular)) {
        a.min = sale;
        a.regular = price;
      }
      a.max = Math.max(a.max, off);
      a.discounts.add(off);
      a.count++;
    }
  }

  const categories: Record<number, CategorySale> = {};
  for (const [id, a] of acc) {
    const mixed = a.discounts.size > 1;
    // "-37%" isolated left-to-right (LRI…PDI), so Arabic/Hebrew pages don't show it as "37%-".
    const pct = `⁦-${a.max}%⁩`;
    categories[id] = {
      salePrice: a.min,
      regularPrice: a.regular,
      maxDiscount: a.max,
      mixed,
      badge: mixed ? t(`حتى ${pct}`, `Up to ${pct}`, `עד ${pct}`) : pct,
      count: a.count,
    };
  }

  const loc = (ar: string | null, en: string | null, he: string | null) => ((locale === "ar" ? ar : locale === "he" ? he : en) ?? "").trim();
  return {
    name: loc(s.nameAr, s.nameEn, s.nameHe) || t("عروض", "Sale", "מבצע"),
    subtitle: loc(s.subtitleAr, s.subtitleEn, s.subtitleHe),
    href: "/sale",
    categories,
  };
}
