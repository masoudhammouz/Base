import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { localeDir, routing } from "@/i18n/routing";
import { getSettings, getShareSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { siteUrl } from "@/lib/site-url";
import { shareMeta, storeIcons, storeShare } from "@/lib/share-meta";
import { AREA_HEADER, FONT_CSS, fontOrDefault, radiusOrDefault, RADIUS_VARS, SYSTEM_THEME_SCRIPT, THEME_COOKIE, themeModeOrDefault, type ThemeMode } from "@/lib/theme";
import { fontVariables, hebrewFamily } from "@/core/fonts";
import { ThemeSync } from "@/core/theme-sync";
import { fonts } from "@/custom/fonts";
import { HebrewDictionary } from "@/core/hebrew";
import { registerHebrew } from "@/lib/t";
import heUi from "../../../messages/he-ui.json";
import "../globals.css";

// Server side of the Hebrew dictionary (also done at startup in src/instrumentation.ts).
registerHebrew(heUi);

const HEX = /^#[0-9a-fA-F]{6}$/;

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const [s, share] = await Promise.all([getSettings(), getShareSettings()]);
  const name = pick(s, "storeName", locale);
  // Link previews: admin share fields → store name / tagline / logo → env → defaults (src/lib/share-meta.ts).
  const store = storeShare(s, share, locale);
  const base = siteUrl();
  return {
    // Resolves relative canonical / hreflang / og URLs (src/lib/seo.ts).
    metadataBase: base ? new URL(base) : undefined,
    title: { default: name, template: `%s | ${name}` },
    description: pick(s, "tagline", locale) || pick(share, "description", locale) || undefined,
    // favicon.ico + 32×32 PNG + apple-touch-icon, generated from the store logo.
    icons: storeIcons(s, store.version),
    // Pages that set their own openGraph replace this one; pages without one inherit it (no og:url:
    // the layout doesn't know the page's path, and crawlers then use the shared URL itself).
    ...shareMeta(store, locale),
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const s = await getSettings();
  // Colors are validated on save; re-check here so nothing odd reaches the CSS.
  const primary = HEX.test(s.primaryColor) ? s.primaryColor : "#111827";
  const accent = HEX.test(s.accentColor) ? s.accentColor : "#c2410c";
  // Font and radius are whitelisted values (src/lib/theme.ts), never free text.
  const font = fontOrDefault(s.fontFamily);
  const radius = RADIUS_VARS[radiusOrDefault(s.radius)];
  // src/custom/fonts.ts may replace the body font (store code, not admin input).
  // Hebrew: Heebo comes FIRST on /he. It only covers Hebrew letters (unicode-range), so everything
  // else falls through to the store font. After it, the store font's metric fallback (local Arial)
  // would draw the Hebrew letters first. ar/en: unchanged.
  const storeFamily = fonts.bodyFamily || FONT_CSS[font];
  const family = locale === "he" ? `${hebrewFamily}, ${storeFamily}` : storeFamily;
  const vars = `--store-primary:${primary};--store-accent:${accent};--store-font:${family};--store-radius-ui:${radius.ui};--store-radius-card:${radius.card}`;

  // Storefront light/dark (src/lib/theme.ts). The admin never gets a theme. The cookie is read only
  // while the toggle is on, so with the Base default (light, no toggle) every visitor gets "light".
  let mode: ThemeMode | null = null;
  if ((await headers()).get(AREA_HEADER) !== "admin") {
    const storeDefault = themeModeOrDefault(s.themeDefault);
    mode = s.themeToggle ? themeModeOrDefault((await cookies()).get(THEME_COOKIE)?.value, storeDefault) : storeDefault;
  }

  return (
    <html
      lang={locale}
      dir={localeDir(locale)}
      className={[fontVariables, fonts.className].filter(Boolean).join(" ")}
      data-theme={mode && mode !== "system" ? mode : undefined}
      data-theme-mode={mode ?? undefined}
      // "system": the inline script below sets data-theme before React hydrates.
      suppressHydrationWarning={mode === "system"}
    >
      <head>
        {mode === "system" && <script dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />}
        {/* Layered, so src/custom/theme.css (unlayered) can still override these. Same layer order as Tailwind's. */}
        <style>{`@layer theme,base,components,utilities;@layer base{:root{${vars}}}`}</style>
      </head>
      <body className="min-h-screen font-sans">
        {mode === "system" && <ThemeSync />}
        <NextIntlClientProvider>
          {locale === "he" && <HebrewDictionary dict={heUi} />}
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
