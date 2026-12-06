"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { rememberLocaleChoice, routing, type Locale } from "@/i18n/routing";
import { useT } from "@/lib/use-t";

/** Each language in its own name and script. */
const LANGS: Record<Locale, { code: string; name: string }> = {
  ar: { code: "AR", name: "العربية" },
  en: { code: "EN", name: "English" },
  he: { code: "HE", name: "עברית" },
};

/** Opens the same page in another language and remembers the choice (src/proxy.ts). */
function useSwitchLocale() {
  const pathname = usePathname();
  const router = useRouter();
  return (next: Locale) => {
    rememberLocaleChoice(next);
    router.replace(`${pathname}${window.location.search}`, { locale: next });
  };
}

const Globe = () => (
  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
  </svg>
);

/**
 * Storefront language picker for the header (tablet/desktop): globe + short code,
 * a small menu with the three languages. Hidden on phones (< 640 px), where the
 * mobile menu lists the languages instead (LanguageList).
 */
export function LanguageMenu() {
  const t = useT();
  const locale = useLocale() as Locale;
  const switchTo = useSwitchLocale();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={box} className="relative hidden sm:block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("اللغة", "Language")}
        className="inline-flex h-11 items-center justify-center gap-1 rounded-full px-2.5 hover:bg-neutral-100"
      >
        <Globe />
        <span className="text-xs font-semibold" dir="ltr">
          {LANGS[locale]?.code}
        </span>
      </button>
      {open && (
        <ul role="menu" className="absolute end-0 top-full z-50 mt-1 min-w-32 overflow-hidden rounded-ui border bg-white py-1 text-sm shadow-lg">
          {routing.locales.map((l) => (
            <li key={l} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={l === locale}
                lang={l}
                dir={l === "en" ? "ltr" : "rtl"}
                onClick={() => {
                  setOpen(false);
                  if (l !== locale) switchTo(l);
                }}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-start hover:bg-neutral-50 ${l === locale ? "font-semibold text-primary" : ""}`}
              >
                <span>{LANGS[l].name}</span>
                <span className="text-xs text-neutral-400" dir="ltr">
                  {LANGS[l].code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Footer: the three languages as small text links, same look as the old footer
 * switch (text-sm font-medium, underline on hover). The current one is plain text.
 */
export function FooterLanguages({ className = "" }: { className?: string }) {
  const t = useT();
  const locale = useLocale() as Locale;
  const switchTo = useSwitchLocale();
  return (
    <div role="group" aria-label={t("اللغة", "Language")} className={`flex flex-wrap items-center gap-x-2 text-sm font-medium ${className}`}>
      {routing.locales.map((l, i) => (
        <span key={l} className="flex items-center gap-x-2">
          {i > 0 && <span aria-hidden className="text-neutral-400">·</span>}
          {l === locale ? (
            <span lang={l} aria-current="true">
              {LANGS[l].name}
            </span>
          ) : (
            <button type="button" lang={l} onClick={() => switchTo(l)} className="font-medium hover:underline">
              {LANGS[l].name}
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

/** The three languages as a row of buttons, for the mobile menu. */
export function LanguageList() {
  const t = useT();
  const locale = useLocale() as Locale;
  const switchTo = useSwitchLocale();
  return (
    <div role="group" aria-label={t("اللغة", "Language")} className="flex flex-wrap items-center gap-2 text-sm">
      <Globe />
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === locale}
          onClick={() => l !== locale && switchTo(l)}
          className={`rounded-full border px-3 py-1.5 ${l === locale ? "border-primary bg-primary text-white" : "hover:border-primary"}`}
        >
          {LANGS[l].name}
        </button>
      ))}
    </div>
  );
}
