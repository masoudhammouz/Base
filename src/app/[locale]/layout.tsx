import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { localeDir, routing } from "@/i18n/routing";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import "../globals.css";

const HEX = /^#[0-9a-fA-F]{6}$/;

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const s = await getSettings();
  const name = pick(s, "storeName", locale);
  return {
    title: { default: name, template: `%s | ${name}` },
    description: pick(s, "tagline", locale) || undefined,
    icons: s.faviconUrl ? { icon: s.faviconUrl } : undefined,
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

  return (
    <html lang={locale} dir={localeDir(locale)}>
      <head>
        <style>{`:root{--store-primary:${primary};--store-accent:${accent}}`}</style>
      </head>
      <body className="min-h-screen font-sans">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
