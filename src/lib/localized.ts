/**
 * Pick the right language column from a DB row.
 *   pick(product, "name", "ar") → product.nameAr
 * Falls back to the other language if the requested one is empty.
 * Hebrew: the `…He` column when the row has one and it's filled, else Arabic.
 */
export function pick<T extends object>(row: T, field: string, locale: string): string {
  const r = row as Record<string, unknown>;
  const ar = r[`${field}Ar`] as string | null | undefined;
  const en = r[`${field}En`] as string | null | undefined;
  if (locale === "he") return ((r[`${field}He`] as string | null | undefined) || ar || en) ?? "";
  return (locale === "ar" ? ar || en : en || ar) ?? "";
}

/**
 * Same as `locale === "ar" ? ar : en`, plus Hebrew: `he` when given and filled, else Arabic.
 *   byLocale(locale, z.nameAr, z.nameEn)    byLocale(locale, p.nameAr, p.nameEn, p.nameHe)
 */
export function byLocale<V>(locale: string, ar: V, en: V, he?: V | null): V {
  if (locale === "en") return en;
  if (locale === "he" && he) return he;
  return ar;
}

export function formatMoney(amount: string | number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : locale === "he" ? "he-IL" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}
