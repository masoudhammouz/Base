"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { rememberLocaleChoice } from "@/i18n/routing";

export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const t = useTranslations("common");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams();

  const other = locale === "ar" ? "en" : "ar";
  const query = search.toString();

  return (
    <button
      type="button"
      onClick={() => {
        // An explicit choice: remembered for URLs without a locale (src/proxy.ts).
        rememberLocaleChoice(other);
        router.replace(`${pathname}${query ? `?${query}` : ""}`, { locale: other });
      }}
      className={`text-sm font-medium hover:underline ${className}`}
    >
      {t("language")}
    </button>
  );
}
