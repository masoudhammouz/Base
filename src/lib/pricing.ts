import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { bestSale, getRunningSales } from "./sales";
import { variantLabels } from "./variants";
import { money, toNumber } from "./utils";

export type CartLine = {
  variantId: number;
  qty: number;
  /** Size the size assistant recommended (analytics only; never affects price or stock). */
  sizeRecommended?: string | null;
};

export type PricedLine = {
  variantId: number;
  productId: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  labelAr: string;
  labelEn: string;
  sku: string;
  image: string | null;
  /** Price charged per unit (after an automatic sale). */
  unitPrice: string;
  /** Regular price per unit (= unitPrice when there's no sale). */
  regularPrice: string;
  /** The sale applied to this line, if any. */
  sale: { id: number; nameAr: string; nameEn: string } | null;
  unitCost: string | null;
  qty: number;
  available: number;
  lineTotal: string;
};

/**
 * Current price, stock and names for cart lines (unavailable ones are dropped).
 * Always computed here on the server, with the sales running right now;
 * prices sent by the browser are never trusted.
 */
export async function priceLines(lines: CartLine[]): Promise<{ lines: PricedLine[]; missing: number[] }> {
  const ids = [...new Set(lines.map((l) => l.variantId))].slice(0, 100);
  if (!ids.length) return { lines: [], missing: [] };
  const [variants, rules] = await Promise.all([
    db.query.productVariants.findMany({
      where: and(inArray(schema.productVariants.id, ids), eq(schema.productVariants.isActive, true)),
      with: {
        product: { with: { images: { limit: 1, orderBy: (i, { asc }) => [asc(i.sortOrder), asc(i.id)] } } },
        options: { with: { value: { with: { attribute: true } } } },
      },
    }),
    getRunningSales(),
  ]);
  const byId = new Map(variants.filter((v) => v.product.status === "active").map((v) => [v.id, v]));
  const out: PricedLine[] = [];
  const missing: number[] = [];
  for (const l of lines) {
    const v = byId.get(l.variantId);
    if (!v) {
      missing.push(l.variantId);
      continue;
    }
    const regular = v.price ?? v.product.price;
    // Per variant: a sale can target one sleeve (lib/sale-match.ts).
    const best = bestSale(rules, v.productId, v.product.categoryId, toNumber(regular), v.options.map((o) => o.attributeValueId));
    const unit = best ? money(best.price) : regular;
    const qty = Math.max(1, Math.min(99, Math.floor(l.qty)));
    const labels = variantLabels(v.options);
    out.push({
      variantId: v.id,
      productId: v.productId,
      slug: v.product.slug,
      nameAr: v.product.nameAr,
      nameEn: v.product.nameEn,
      labelAr: labels.ar,
      labelEn: labels.en,
      sku: v.sku,
      image: v.product.images[0]?.url ?? null,
      unitPrice: unit,
      regularPrice: regular,
      sale: best ? { id: best.sale.id, nameAr: best.sale.nameAr, nameEn: best.sale.nameEn } : null,
      unitCost: v.costPrice ?? v.product.costPrice,
      qty,
      available: v.stockQuantity,
      lineTotal: money(toNumber(unit) * qty),
    });
  }
  return { lines: out, missing };
}

/** Total saved by automatic sales on these lines. */
export function saleSavings(lines: Pick<PricedLine, "unitPrice" | "regularPrice" | "qty">[]) {
  return Math.round(lines.reduce((s, l) => s + (toNumber(l.regularPrice) - toNumber(l.unitPrice)) * l.qty, 0) * 100) / 100;
}

export type CouponResult =
  | { ok: true; coupon: typeof schema.coupons.$inferSelect; discount: number; freeShipping: boolean }
  | { ok: false; reason: "not_found" | "expired" | "min_order" | "used_up" | "sale_items"; minOrder?: string };

/**
 * Coupons apply on top of sale prices. A coupon with `excludeSaleItems`
 * only discounts the lines that are not in a sale. The minimum order is
 * checked against the whole subtotal.
 */
export async function evaluateCoupon(code: string, lines: Pick<PricedLine, "lineTotal" | "sale">[]): Promise<CouponResult> {
  const c = await db.query.coupons.findFirst({ where: eq(schema.coupons.code, code.trim().toUpperCase()) });
  if (!c || !c.isActive) return { ok: false, reason: "not_found" };
  const now = new Date();
  if ((c.startsAt && c.startsAt > now) || (c.expiresAt && c.expiresAt < now)) return { ok: false, reason: "expired" };
  if (c.maxUses != null && c.usedCount >= c.maxUses) return { ok: false, reason: "used_up" };
  const subtotal = lines.reduce((s, l) => s + toNumber(l.lineTotal), 0);
  if (c.minOrderTotal && subtotal < toNumber(c.minOrderTotal)) return { ok: false, reason: "min_order", minOrder: c.minOrderTotal };
  const base = c.excludeSaleItems ? lines.filter((l) => !l.sale).reduce((s, l) => s + toNumber(l.lineTotal), 0) : subtotal;
  if (c.type !== "free_shipping" && base <= 0) return { ok: false, reason: "sale_items" };
  const discount = c.type === "percent" ? Math.min(base, (base * toNumber(c.value)) / 100) : c.type === "fixed" ? Math.min(base, toNumber(c.value)) : 0;
  return { ok: true, coupon: c, discount: Math.round(discount * 100) / 100, freeShipping: c.type === "free_shipping" };
}

export function shippingFee(zone: { price: string; freeShippingThreshold: string | null } | null | undefined, subtotalAfterDiscount: number, freeShipping: boolean) {
  if (!zone) return 0;
  if (freeShipping) return 0;
  if (zone.freeShippingThreshold && subtotalAfterDiscount >= toNumber(zone.freeShippingThreshold)) return 0;
  return toNumber(zone.price);
}
