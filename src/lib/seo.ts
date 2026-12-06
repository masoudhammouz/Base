import type { Metadata } from "next";
import { siteUrl } from "./site-url";

/**
 * canonical + hreflang for a storefront page. `path` is the path after the
 * locale ("" for home, "/shop", "/products/x"). Absolute when
 * NEXT_PUBLIC_SITE_URL is set (as search engines expect), relative otherwise.
 * x-default points to Arabic, the store's default language: a URL without a
 * locale always opens Arabic (src/proxy.ts).
 */
export function localeAlternates(locale: string, path: string): Metadata["alternates"] {
  const site = siteUrl();
  return {
    canonical: `${site}/${locale}${path}`,
    languages: { ar: `${site}/ar${path}`, en: `${site}/en${path}`, he: `${site}/he${path}`, "x-default": `${site}/ar${path}` },
  };
}
