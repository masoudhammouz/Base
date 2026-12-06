/**
 * Turns catalog rows into the props the `src/custom/` slots receive.
 * Pure functions (no DB): safe on the server and in the browser.
 */
import type { CollectionTag, ProductCard, ProductDetail, Zone } from "@/lib/catalog";
import { displayPrice } from "@/lib/display-price";
import { byLocale } from "@/lib/localized";
import type { CardAttribute, CollectionInfo, ProductCardData, ProductVariantInfo, ShippingZoneInfo } from "./custom-types";

/** Collections → slot props (localized name + link). */
export function toCollectionInfo(list: CollectionTag[] | undefined, locale: string): CollectionInfo[] {
  return (list ?? []).map((c) => ({
    id: c.id,
    slug: c.slug,
    name: byLocale(locale, c.nameAr, c.nameEn),
    nameAr: c.nameAr,
    nameEn: c.nameEn,
    href: `/collections/${c.slug}`,
    accentColor: c.accentColor,
  }));
}

/** Active shipping zones → slot props (numbers, localized name). */
export function toZoneInfo(zones: Zone[], locale: string): ShippingZoneInfo[] {
  return zones.map((z) => ({
    id: z.id,
    name: byLocale(locale, z.nameAr, z.nameEn),
    nameAr: z.nameAr,
    nameEn: z.nameEn,
    price: Number(z.price),
    freeShippingThreshold: z.freeShippingThreshold == null ? null : Number(z.freeShippingThreshold),
    estimatedDaysMin: z.estimatedDaysMin ?? null,
    estimatedDaysMax: z.estimatedDaysMax ?? null,
  }));
}

export function toCardData(p: ProductCard, locale: string, currency: string, lowStockThreshold: number): ProductCardData {
  const ar = locale !== "en"; // Hebrew: Arabic attribute values
  const attrs = new Map<string, CardAttribute>();
  for (const v of p.inStockValues ?? []) {
    const a = attrs.get(v.attributeCode) ?? { code: v.attributeCode, name: ar ? v.attributeAr : v.attributeEn, values: [] };
    a.values.push({ id: v.id, value: ar ? v.valueAr : v.valueEn, colorHex: v.colorHex });
    attrs.set(v.attributeCode, a);
  }
  const inStock = p.stock > 0;
  return {
    id: p.id,
    slug: p.slug,
    name: byLocale(locale, p.nameAr, p.nameEn, p.nameHe),
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    href: `/products/${p.slug}`,
    image1: p.image1,
    image2: p.image2,
    pricing: displayPrice(p, locale, currency),
    currency,
    stock: p.stock,
    inStock,
    lowStock: inStock && p.stock <= lowStockThreshold,
    isNew: p.isNew,
    categoryId: p.categoryId,
    categorySlug: p.categorySlug ?? null,
    parentCategorySlug: p.parentCategorySlug ?? null,
    colors: p.colors.map((c) => ({ hex: c.hex, name: ar ? c.nameAr : c.nameEn })),
    attributes: [...attrs.values()],
    collections: toCollectionInfo(p.collections, locale),
    longSleeve: !!p.longSleeveInStock,
  };
}

/** Product page variants keyed by attribute code, with final prices. */
export function toVariantInfo(product: ProductDetail, locale: string, currency: string): ProductVariantInfo[] {
  return product.variants.map((v) => {
    const values: Record<string, number> = {};
    for (const a of product.attributes) {
      const val = a.values.find((x) => v.valueIds.includes(x.id));
      if (val) values[a.code] = val.id;
    }
    return {
      id: v.id,
      sku: v.sku,
      stock: v.stock,
      values,
      pricing: displayPrice({ price: v.price, salePrice: v.salePrice, sale: v.sale, compareAtPrice: product.compareAtPrice }, locale, currency),
    };
  });
}
