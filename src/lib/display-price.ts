import { saleBadge, type SaleTag } from "./sale-badge";

/**
 * What the storefront shows for a price. ONE helper for the product card and
 * the product page (and every custom slot), so no design can show a price
 * different from what checkout charges.
 *
 * Input comes from the server: `salePrice`/`sale` are the best running
 * automatic sale (lib/sales.ts, the same rule checkout uses). A manual
 * `compareAtPrice` is display only, and is ignored while a real sale applies.
 */
export type DisplayPrice = {
  /** The unit price the customer pays now (= checkout price). */
  price: string;
  /** Regular price before any automatic sale. */
  basePrice: string;
  /** Price after the running sale, or null when not in a sale. */
  salePrice: string | null;
  /** The automatic sale applied, if any. */
  sale: SaleTag | null;
  /** Manual "was" price set on the product (display only). */
  compareAtPrice: string | null;
  /** Struck-through price to show next to `price`, or null. */
  was: string | null;
  /** True when a struck-through price is shown (real sale or manual compare-at). */
  onSale: boolean;
  /** Badge text ("-20%", the admin's badge, …) or "" when not on sale. */
  badge: string;
};

export function displayPrice(
  input: { price: string; salePrice: string | null; sale: SaleTag | null; compareAtPrice: string | null },
  locale: string,
  currency: string,
): DisplayPrice {
  const { price: basePrice, salePrice, sale, compareAtPrice } = input;
  const manual = !sale && !!compareAtPrice && Number(compareAtPrice) > Number(basePrice);
  const price = sale && salePrice ? salePrice : basePrice;
  const was = sale ? basePrice : manual ? compareAtPrice : null;
  const badge = sale ? saleBadge(sale, locale, currency) : manual ? `-${Math.round((1 - Number(basePrice) / Number(compareAtPrice)) * 100)}%` : "";
  return { price, basePrice, salePrice: sale ? salePrice : null, sale, compareAtPrice, was, onSale: !!was, badge };
}
