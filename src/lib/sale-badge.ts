import { formatPrice } from "./utils";

/** What the storefront needs to know about the sale applied to a product (safe to send to the browser). */
export type SaleTag = {
  id: number;
  nameAr: string;
  nameEn: string;
  type: "percent" | "fixed";
  value: number;
  badgeAr: string | null;
  badgeEn: string | null;
};

/** The admin's badge text, else "-20%" / "-15₪". */
export function saleBadge(sale: SaleTag, locale: string, currency: string) {
  const custom = locale !== "en" ? sale.badgeAr || sale.badgeEn : sale.badgeEn || sale.badgeAr; // Hebrew: Arabic
  if (custom) return custom;
  return sale.type === "percent" ? `-${sale.value}%` : `-${formatPrice(sale.value, currency, locale)}`;
}
