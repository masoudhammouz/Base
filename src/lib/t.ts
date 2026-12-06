/**
 * Tiny bilingual text helper.
 *   const t = tr(locale);  t("حفظ", "Save")
 * Used for admin + storefront UI strings so each string keeps both
 * languages side by side (easy to edit, impossible to forget one).
 *
 * Hebrew (storefront only): the text comes from the Hebrew dictionary
 * (messages/he-ui.json, keyed by the English text), or from an optional third
 * argument for text built from values: t("…", `Only ${n} left`, `נשארו רק ${n}`).
 * Text without a Hebrew version shows in English. The dictionary is registered
 * on the server at startup (src/instrumentation.ts) and in the browser only on
 * /he pages (src/core/hebrew.tsx), so Arabic/English pages never download it.
 */
export type T = (ar: string, en: string, he?: string) => string;

type Dict = Record<string, string>;
const KEY = "__storeHebrewDict";

/** Makes the Hebrew dictionary available to tr() in this process / browser tab. */
export function registerHebrew(dict: Dict) {
  (globalThis as { [KEY]?: Dict })[KEY] = dict;
}

function hebrew(en: string, he: string | undefined) {
  return he ?? (globalThis as { [KEY]?: Dict })[KEY]?.[en] ?? en;
}

export function tr(locale: string): T {
  return (ar, en, he) => (locale === "ar" ? ar : locale === "he" ? hebrew(en, he) : en);
}
