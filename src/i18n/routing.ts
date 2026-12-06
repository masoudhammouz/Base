import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["ar", "en", "he"],
  defaultLocale: "ar",
  localePrefix: "always",
  // Arabic is always the default: a URL without a locale goes to /ar whatever
  // the browser's Accept-Language says. Only an explicit choice with the
  // language switch (our own LANG_COOKIE, see src/proxy.ts) sends it to /en or /he.
  // next-intl's own cookie is off too: it would be set by just opening an /en link.
  localeDetection: false,
  localeCookie: false,
});

export type Locale = (typeof routing.locales)[number];

/** Arabic and Hebrew are right-to-left. */
export const localeDir = (locale: string) => (locale === "ar" || locale === "he" ? "rtl" : "ltr");

/** The storefront locale for a value from a form or URL (anything unknown → Arabic). */
export const storeLocale = (v: unknown): Locale => (v === "en" || v === "he" ? v : "ar");

/** Set only by the language switch; read by src/proxy.ts for URLs without a locale. */
export const LANG_COOKIE = "lang";
export const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Call from a language switch (browser only) before navigating to the other locale. */
export function rememberLocaleChoice(locale: string) {
  document.cookie = `${LANG_COOKIE}=${storeLocale(locale)}; path=/; max-age=${LANG_COOKIE_MAX_AGE}; samesite=lax`;
}
