/**
 * Tiny bilingual text helper.
 *   const t = tr(locale);  t("حفظ", "Save")
 * Used for admin + storefront UI strings so each string keeps both
 * languages side by side (easy to edit, impossible to forget one).
 */
export type T = (ar: string, en: string) => string;

export function tr(locale: string): T {
  return (ar, en) => (locale === "ar" ? ar : en);
}
