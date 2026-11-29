/**
 * Per-store look settings (admin → Settings → Look & colors).
 * Shared by the server (layout/home) and the admin form — no server-only imports.
 */

export const FONTS = ["IBM Plex Sans Arabic", "Cairo", "Tajawal"] as const;
export type FontFamily = (typeof FONTS)[number];

/** CSS value for --store-font per family: the variables next/font defines (src/core/fonts.ts). */
export const FONT_CSS: Record<FontFamily, string> = {
  "IBM Plex Sans Arabic": "var(--font-plex)",
  Cairo: "var(--font-cairo)",
  Tajawal: "var(--font-tajawal)",
};

export const RADII = ["sharp", "rounded", "pill"] as const;
export type Radius = (typeof RADII)[number];

/** CSS values per radius style: ui = buttons/inputs, card = cards & product images. */
export const RADIUS_VARS: Record<Radius, { ui: string; card: string }> = {
  sharp: { ui: "0px", card: "0px" },
  rounded: { ui: "0.5rem", card: "1rem" },
  pill: { ui: "9999px", card: "1.5rem" },
};

export const HOME_SECTION_KEYS = ["hero", "banners", "countdown", "trust-bar", "categories", "new", "featured", "best"] as const;
export type HomeSectionKey = (typeof HOME_SECTION_KEYS)[number];
export type HomeSection = { key: HomeSectionKey; enabled: boolean };

export const HOME_SECTION_LABELS: Record<HomeSectionKey, [string, string]> = {
  hero: ["الواجهة (من «الصفحة الرئيسية»)", "Hero (from “Home page”)"],
  banners: ["البنرات", "Banners"],
  countdown: ["العدّ التنازلي لحدث", "Event countdown"],
  "trust-bar": ["شريط المزايا (دفع عند الاستلام، توصيل…)", "Trust bar (COD, delivery…)"],
  categories: ["التصنيفات", "Categories"],
  new: ["وصل حديثاً", "New arrivals"],
  featured: ["مختارات", "Featured"],
  best: ["الأكثر مبيعاً", "Best sellers"],
};

export const DEFAULT_HOME_SECTIONS: HomeSection[] = HOME_SECTION_KEYS.map((key) => ({ key, enabled: true }));

/**
 * Keeps the saved order, drops unknown keys, and adds sections the template
 * added later (enabled) at their default position: right before the next
 * section that follows them in HOME_SECTION_KEYS.
 */
export function normalizeHomeSections(input: unknown): HomeSection[] {
  const out: HomeSection[] = [];
  const seen = new Set<string>();
  if (Array.isArray(input)) {
    for (const s of input) {
      const key = (s as { key?: unknown })?.key;
      if (typeof key === "string" && (HOME_SECTION_KEYS as readonly string[]).includes(key) && !seen.has(key)) {
        seen.add(key);
        out.push({ key: key as HomeSectionKey, enabled: (s as { enabled?: unknown }).enabled !== false });
      }
    }
  }
  HOME_SECTION_KEYS.forEach((key, i) => {
    if (seen.has(key)) return;
    const next = HOME_SECTION_KEYS.slice(i + 1).find((k) => seen.has(k));
    const at = next ? out.findIndex((s) => s.key === next) : -1;
    if (at >= 0) out.splice(at, 0, { key, enabled: true });
    else out.push({ key, enabled: true });
    seen.add(key);
  });
  return out;
}

export function fontOrDefault(v: string | null | undefined): FontFamily {
  return (FONTS as readonly string[]).includes(v ?? "") ? (v as FontFamily) : "IBM Plex Sans Arabic";
}

export function radiusOrDefault(v: string | null | undefined): Radius {
  return (RADII as readonly string[]).includes(v ?? "") ? (v as Radius) : "rounded";
}

/**
 * Storefront light/dark mode. The visitor's choice lives in the `theme` cookie
 * (read only while the toggle is on); the store default is a setting. The
 * server puts `data-theme="light|dark"` on <html>; for "system" a tiny inline
 * script resolves prefers-color-scheme before first paint. `data-theme-mode`
 * carries the preference itself. The admin never gets either attribute.
 */
export const THEME_MODES = ["system", "light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export const THEME_COOKIE = "theme";
/** Request header set by src/proxy.ts: "admin" on admin pages (never themed), else "store". */
export const AREA_HEADER = "x-store-area";

export function themeModeOrDefault(v: string | null | undefined, fallback: ThemeMode = "light"): ThemeMode {
  return (THEME_MODES as readonly string[]).includes(v ?? "") ? (v as ThemeMode) : fallback;
}

/** Inline <head> script for "system": sets data-theme before first paint and follows OS changes until the visitor picks a side. */
export const SYSTEM_THEME_SCRIPT =
  "(function(){try{var d=document.documentElement,m=matchMedia('(prefers-color-scheme: dark)'),f=function(){if(d.dataset.themeMode==='system')d.dataset.theme=m.matches?'dark':'light'};f();m.addEventListener('change',f)}catch(e){}})()";
