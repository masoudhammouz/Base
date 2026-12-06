"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { tr } from "@/lib/t";
import { localeDir, storeLocale } from "@/i18n/routing";
import "./globals.css";

/**
 * Last-resort 500: an error in a layout (e.g. the database is unreachable), so
 * no store layout, settings or translations provider is available here. Same
 * look as the Base 404 with the CSS defaults; the locale comes from the URL.
 */
export default function GlobalError({ error }: { error: unknown }) {
  const params = useParams<{ locale?: string }>();
  const locale = storeLocale(params?.locale);
  const t = tr(locale);
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang={locale} dir={localeDir(locale)}>
      <body>
        <title>{t("صار خطأ", "Something went wrong")}</title>
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
          <h1 className="text-6xl font-bold text-primary">500</h1>
          <p className="text-neutral-600">{t("صار خطأ، جرّب كمان شوي", "Something went wrong, please try again shortly")}</p>
          {/* A plain link: a full page load, so the app starts fresh. */}
          <a href={`/${locale}`} className="btn-primary">
            {t("رجوع للرئيسية", "Back to home")}
          </a>
        </div>
      </body>
    </html>
  );
}
