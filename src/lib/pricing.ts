import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { variantLabels } from "./variants";
import { money, toNumber } from "./utils";

export type CartLine = {
  variantId: number;
  qty: number;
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
  unitPrice: string;
  unitCost: string | null;
  qty: number;
  available: number;
  lineTotal: string;
};

/** Current price, stock and names for cart lines (unavailable ones are dropped). */
export async function priceLines(lines: CartLine[]): Promise<{ lines: PricedLine[]; missing: number[] }> {
  const ids = [...new Set(lines.map((l) => l.variantId))].slice(0, 100);
  if (!ids.length) return { lines: [], missing: [] };
  const variants = await db.query.productVariants.findMany({
    where: and(inArray(schema.productVariants.id, ids), eq(schema.productVariants.isActive, true)),
    with: {
      product: { with: { images: { limit: 1, orderBy: (i, { asc }) => [asc(i.sortOrder), asc(i.id)] } } },
      options: { with: { value: { with: { attribute: true } } } },
    },
  });
  const byId = new Map(variants.filter((v) => v.product.status === "active").map((v) => [v.id, v]));
  const out: PricedLine[] = [];
  const missing: number[] = [];
  for (const l of lines) {
    const v = byId.get(l.variantId);
    if (!v) {
      missing.push(l.variantId);
      continue;
    }
    const unit = v.price ?? v.product.price;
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
      unitCost: v.costPrice ?? v.product.costPrice,
      qty,
      available: v.stockQuantity,
      lineTotal: money(toNumber(unit) * qty),
    });
  }
  return { lines: out, missing };
}

export type CouponResult =
  | { ok: true; coupon: typeof schema.coupons.$inferSelect; discount: number; freeShipping: boolean }
  | { ok: false; reason: "not_found" | "expired" | "min_order" | "used_up"; minOrder?: string };

export async function evaluateCoupon(code: string, subtotal: number): Promise<CouponResult> {
  const c = await db.query.coupons.findFirst({ where: eq(schema.coupons.code, code.trim().toUpperCase()) });
  if (!c || !c.isActive) return { ok: false, reason: "not_found" };
  const now = new Date();
  if ((c.startsAt && c.startsAt > now) || (c.expiresAt && c.expiresAt < now)) return { ok: false, reason: "expired" };
  if (c.maxUses != null && c.usedCount >= c.maxUses) return { ok: false, reason: "used_up" };
  if (c.minOrderTotal && subtotal < toNumber(c.minOrderTotal)) return { ok: false, reason: "min_order", minOrder: c.minOrderTotal };
  const discount =
    c.type === "percent" ? Math.min(subtotal, (subtotal * toNumber(c.value)) / 100) : c.type === "fixed" ? Math.min(subtotal, toNumber(c.value)) : 0;
  return { ok: true, coupon: c, discount: Math.round(discount * 100) / 100, freeShipping: c.type === "free_shipping" };
}

export function shippingFee(zone: { price: string; freeShippingThreshold: string | null } | null | undefined, subtotalAfterDiscount: number, freeShipping: boolean) {
  if (!zone) return 0;
  if (freeShipping) return 0;
  if (zone.freeShippingThreshold && subtotalAfterDiscount >= toNumber(zone.freeShippingThreshold)) return 0;
  return toNumber(zone.price);
}
