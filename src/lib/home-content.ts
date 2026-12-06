/**
 * Home page content set in admin → Home page (announcement bar, hero, featured
 * picks, event countdown). Stored on the settings row. Shared by the server,
 * the admin form and store slots, so no server-only imports here.
 *
 * Every field is optional: an empty value means "fall back to the default".
 */

export type Announcement = { ar: string; en: string };

export type HeroContent = {
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  image: string;
  primaryTextAr: string;
  primaryTextEn: string;
  primaryLink: string;
  secondaryTextAr: string;
  secondaryTextEn: string;
  secondaryLink: string;
};

export type CountdownContent = {
  titleAr: string;
  titleEn: string;
  /** ISO instant the countdown ends (typed by the admin in Palestine time). */
  endsAt: string;
  link: string;
  image: string;
};

export const MAX_ANNOUNCEMENTS = 10;
export const MAX_FEATURED_PRODUCTS = 11;
export const MAX_FEATURED_CATEGORIES = 20;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
// Hebrew shows the Arabic text (the admin fills Arabic/English only).
const loc = (ar: unknown, en: unknown, locale: string) => (locale !== "en" ? str(ar) || str(en) : str(en) || str(ar));

/**
 * The announcement messages to show, in the locale (other language as fallback).
 * Empty list = no bar. While the new list is empty, the legacy single field is used.
 */
export function announcementMessages(
  s: { announcements?: unknown; announcementEnabled?: boolean | null; announcementAr?: string | null; announcementEn?: string | null },
  locale: string,
): string[] {
  if (s.announcementEnabled === false) return [];
  const list = Array.isArray(s.announcements) ? (s.announcements as Partial<Announcement>[]) : [];
  const msgs = list.map((m) => loc(m?.ar, m?.en, locale)).filter(Boolean);
  if (msgs.length) return msgs;
  const legacy = loc(s.announcementAr, s.announcementEn, locale);
  return legacy ? [legacy] : [];
}

/** A link typed by the admin → href for the storefront ("/shop" → "/ar/shop"; external links unchanged). */
export function storeHref(link: string | null | undefined, locale: string): string | null {
  const l = str(link);
  if (!l) return null;
  if (l.startsWith("/") && !l.startsWith("//")) return l === `/${locale}` || l.startsWith(`/${locale}/`) ? l : `/${locale}${l}`;
  return /^https?:\/\//i.test(l) ? l : null;
}

export type ResolvedButton = { text: string; href: string };

/** Hero in one locale. `null` when the admin left it empty (title and image both blank). */
export type ResolvedHero = {
  title: string;
  subtitle: string;
  image: string | null;
  primary: ResolvedButton | null;
  secondary: ResolvedButton | null;
};

export function resolveHero(h: Partial<HeroContent> | null | undefined, locale: string): ResolvedHero | null {
  if (!h) return null;
  const title = loc(h.titleAr, h.titleEn, locale);
  const image = str(h.image) || null;
  if (!title && !image) return null;
  const button = (ar: unknown, en: unknown, link: unknown): ResolvedButton | null => {
    const text = loc(ar, en, locale);
    const href = storeHref(str(link), locale);
    return text && href ? { text, href } : null;
  };
  return {
    title,
    subtitle: loc(h.subtitleAr, h.subtitleEn, locale),
    image,
    primary: button(h.primaryTextAr, h.primaryTextEn, h.primaryLink),
    secondary: button(h.secondaryTextAr, h.secondaryTextEn, h.secondaryLink),
  };
}

/** Countdown in one locale. `null` when not set, or once the time has passed. */
export type ResolvedCountdown = { title: string; endsAt: string; href: string | null; image: string | null };

export function resolveCountdown(c: Partial<CountdownContent> | null | undefined, locale: string, now = Date.now()): ResolvedCountdown | null {
  if (!c) return null;
  const endsAt = str(c.endsAt);
  const at = endsAt ? new Date(endsAt).getTime() : NaN;
  if (!Number.isFinite(at) || at <= now) return null;
  return {
    title: loc(c.titleAr, c.titleEn, locale),
    endsAt: new Date(at).toISOString(),
    href: storeHref(str(c.link), locale),
    image: str(c.image) || null,
  };
}
