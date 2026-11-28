/**
 * Pick the right language column from a DB row.
 *   pick(product, "name", "ar") → product.nameAr
 * Falls back to the other language if the requested one is empty.
 */
export function pick<T extends object>(row: T, field: string, locale: string): string {
  const r = row as Record<string, unknown>;
  const ar = r[`${field}Ar`] as string | null | undefined;
  const en = r[`${field}En`] as string | null | undefined;
  return (locale === "ar" ? ar || en : en || ar) ?? "";
}

export function formatMoney(amount: string | number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}
