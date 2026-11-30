import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { localeDir, routing } from "@/i18n/routing";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { absoluteUrl, defaultOgImages, siteUrl } from "@/lib/site-url";
import { AREA_HEADER, FONT_CSS, fontOrDefault, radiusOrDefault, RADIUS_VARS, SYSTEM_THEME_SCRIPT, THEME_COOKIE, themeModeOrDefault, type ThemeMode } from "@/lib/theme";
import { fontVariables } from "@/core/fonts";
import { ThemeSync } from "@/core/theme-sync";
import { fonts } from "@/custom/fonts";
import "../globals.css";

const HEX = /^#[0-9a-fA-F]{6}$/;

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const s = await getSettings();
  const name = pick(s, "storeName", locale);
  // Favicon / default share image: full URL or a site path, resolved against NEXT_PUBLIC_SITE_URL.
  const icon = absoluteUrl(s.faviconUrl);
  const ogImages = defaultOgImages(s.ogImageUrl);
  const base = siteUrl();
  return {
    // Resolves relative canonical / hreflang / og URLs (src/lib/seo.ts).
    metadataBase: base ? new URL(base) : undefined,
    title: { default: name, template: `%s | ${name}` },
    description: pick(s, "tagline", locale) || undefined,
    icons: icon ? { icon } : undefined,
    // Pages that set their own openGraph replace this one; pages without one inherit it.
    openGraph: ogImages ? { images: ogImages } : undefined,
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
  const family = fonts.bodyFamily || FONT_CSS[font];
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
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
