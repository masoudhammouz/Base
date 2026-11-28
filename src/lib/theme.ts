/**
 * Per-store look settings (admin → Settings → Look & colors).
 * Shared by the server (layout/home) and the admin form — no server-only imports.
 */

export const FONTS = ["IBM Plex Sans Arabic", "Cairo", "Tajawal"] as const;
export type FontFamily = (typeof FONTS)[number];

export const RADII = ["sharp", "rounded", "pill"] as const;
export type Radius = (typeof RADII)[number];

/** CSS values per radius style: ui = buttons/inputs, card = cards & product images. */
export const RADIUS_VARS: Record<Radius, { ui: string; card: string }> = {
  sharp: { ui: "0px", card: "0px" },
  rounded: { ui: "0.5rem", card: "1rem" },
  pill: { ui: "9999px", card: "1.5rem" },
};

export const HOME_SECTION_KEYS = ["banners", "trust-bar", "categories", "new", "featured", "best"] as const;
export type HomeSectionKey = (typeof HOME_SECTION_KEYS)[number];
export type HomeSection = { key: HomeSectionKey; enabled: boolean };

export const HOME_SECTION_LABELS: Record<HomeSectionKey, [string, string]> = {
  banners: ["البنرات", "Banners"],
  "trust-bar": ["شريط المزايا (دفع عند الاستلام، توصيل…)", "Trust bar (COD, delivery…)"],
  categories: ["التصنيفات", "Categories"],
  new: ["وصل حديثاً", "New arrivals"],
  featured: ["مختارات", "Featured"],
  best: ["الأكثر مبيعاً", "Best sellers"],
};

export const DEFAULT_HOME_SECTIONS: HomeSection[] = HOME_SECTION_KEYS.map((key) => ({ key, enabled: true }));

/** Keeps the saved order, drops unknown keys, appends sections added to the template later (enabled). */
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
  for (const key of HOME_SECTION_KEYS) if (!seen.has(key)) out.push({ key, enabled: true });
  return out;
}

export function fontOrDefault(v: string | null | undefined): FontFamily {
  return (FONTS as readonly string[]).includes(v ?? "") ? (v as FontFamily) : "IBM Plex Sans Arabic";
}

export function radiusOrDefault(v: string | null | undefined): Radius {
  return (RADII as readonly string[]).includes(v ?? "") ? (v as Radius) : "rounded";
}
