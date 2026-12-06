/**
 * "Only N left" — one rule and one text for the whole store (product page,
 * slots, server or browser). Low = in stock and at or below the store's
 * low-stock threshold (admin → Settings).
 */
export type LowStockHint = {
  /** Pieces left (1…threshold). */
  left: number;
  /** Localized message, e.g. «باقي 2 قطع بس» / "Only 2 left". */
  text: string;
};

export function lowStockHint(stock: number | null | undefined, threshold: number, locale: string): LowStockHint | null {
  if (stock == null || stock <= 0 || stock > threshold) return null;
  const text =
    locale === "ar"
      ? `باقي ${stock} ${stock === 1 ? "قطعة" : "قطع"} بس`
      : locale === "he"
        ? stock === 1
          ? "נשאר פריט אחרון"
          : `נשארו רק ${stock}`
        : `Only ${stock} left`;
  return { left: stock, text };
}
