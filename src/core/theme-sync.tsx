"use client";

import { useLayoutEffect } from "react";

/**
 * Backup for the inline "system" theme script (src/lib/theme.ts). Pages that
 * Next renders on the client — e.g. every notFound() 404, which arrives as an
 * empty error shell without our <head> — never run that script, so this sets
 * data-theme before paint and follows OS changes. Rendered only in "system" mode.
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    const d = document.documentElement;
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      if (d.dataset.themeMode === "system") d.dataset.theme = m.matches ? "dark" : "light";
    };
    apply();
    m.addEventListener("change", apply);
    return () => m.removeEventListener("change", apply);
  }, []);
  return null;
}
