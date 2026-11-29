"use client";

import { useSyncExternalStore } from "react";
import type { ThemeToggleProps } from "@/core/custom-types";
import { tr } from "@/lib/t";
import { THEME_COOKIE } from "@/lib/theme";

/* Storefront light/dark helpers (see src/lib/theme.ts). Usable from any store client component. */

function subscribe(onChange: () => void) {
  const o = new MutationObserver(onChange);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
}
const readDark = () => document.documentElement.dataset.theme === "dark";

/** True/false once hydrated (null during SSR + hydration, when the server can't know "system"). */
export function useIsDark(): boolean | null {
  return useSyncExternalStore(subscribe, readDark, () => null);
}

/** Switches the page now and remembers the choice for a year (the `theme` cookie the layout reads). */
export function setTheme(next: "light" | "dark") {
  const d = document.documentElement;
  d.dataset.theme = next;
  d.dataset.themeMode = next;
  document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Base light/dark toggle (default of src/custom/ThemeToggle.tsx): a 44 px icon button.
 * The icon is chosen by CSS (`dark:` follows <html data-theme>), so it's right on first paint.
 */
export function DefaultThemeToggle({ locale, className }: ThemeToggleProps) {
  const t = tr(locale);
  const dark = useIsDark();
  return (
    <button
      type="button"
      aria-label={t("الوضع الداكن", "Dark mode")}
      aria-pressed={dark ?? undefined}
      onClick={() => setTheme(readDark() ? "light" : "dark")}
      className={className ?? "inline-flex size-11 items-center justify-center rounded-full hover:bg-neutral-100"}
    >
      {/* Moon in light mode, sun in dark mode. */}
      <svg viewBox="0 0 24 24" className="size-5 dark:hidden" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
      </svg>
      <svg viewBox="0 0 24 24" className="hidden size-5 dark:block" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    </button>
  );
}
