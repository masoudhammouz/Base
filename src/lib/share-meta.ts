/**
 * Link previews (WhatsApp, Instagram, Facebook, X…): Open Graph + Twitter card
 * tags and the store icons. Pure helpers, used by generateMetadata only, so the
 * tags are always in the server-rendered <head> (crawlers like facebookexternalhit
 * and WhatsApp are in Next's htmlLimitedBots list and get blocking metadata).
 *
 * Store-agnostic: everything comes from admin settings, then env
 * (SHARE_TITLE, SHARE_DESCRIPTION, SHARE_IMAGE_URL), then safe defaults.
 */
import type { Metadata } from "next";
import type { Settings } from "@/db/schema";
import type { ShareSettings } from "./settings";
import { pick } from "./localized";
import { absoluteUrl, siteUrl } from "./site-url";

export type ShareImage = { url: string; width?: number; height?: number; type?: string; alt?: string };

/** What a page shares when it has nothing of its own. */
export type StoreShare = { siteName: string; title: string; description: string; image: ShareImage | null; version: number };

const isCloudinary = (u: string) => u.includes("res.cloudinary.com") && u.includes("/upload/");
const cld = (u: string, t: string) => u.replace("/upload/", `/upload/${t}/`);
const withVersion = (u: string, v?: number) => (v ? `${u}${u.includes("?") ? "&" : "?"}v=${v}` : u);

/**
 * og:image entry. Cloudinary images become exactly 1200×630 JPG (padded, never
 * cropped; q_auto keeps them small) because WhatsApp doesn't reliably show
 * WebP/AVIF. Other URLs are used as they are (absolute when NEXT_PUBLIC_SITE_URL is set).
 * `bg`: padding color — "auto" (matches the photo's edges) for photos, "white" for logos.
 */
export function shareImage(src: string | null | undefined, opts: { alt?: string; bg?: "auto" | "white"; version?: number } = {}): ShareImage | null {
  const u = absoluteUrl(src);
  if (!u) return null;
  if (isCloudinary(u)) {
    const url = cld(u, `c_pad,b_${opts.bg ?? "white"},w_1200,h_630,f_jpg,q_auto`);
    return { url: withVersion(url, opts.version), width: 1200, height: 630, type: "image/jpeg", alt: opts.alt };
  }
  return { url: withVersion(u, opts.version), alt: opts.alt };
}

/** Store-wide share defaults: admin share fields → store name / tagline → env → defaults. */
export function storeShare(s: Settings, share: ShareSettings, locale: string): StoreShare {
  const ar = locale === "ar";
  const he = locale === "he";
  const siteName = pick(s, "storeName", locale) || process.env.SHARE_TITLE?.trim() || (ar ? "المتجر" : he ? "החנות" : "Store");
  const title = pick(share, "title", locale) || siteName;
  const description =
    pick(share, "description", locale) ||
    pick(s, "tagline", locale) ||
    process.env.SHARE_DESCRIPTION?.trim() ||
    (ar ? `تسوّق أونلاين من ${siteName}` : he ? `קנו אונליין ב־${siteName}` : `Shop online at ${siteName}`);
  // Any settings save changes this, so a new share image gets a new URL (WhatsApp/Facebook re-fetch it).
  const version = Math.max(new Date(s.updatedAt).getTime() || 0, share.updatedAt || 0);
  const image =
    shareImage(s.ogImageUrl, { alt: title, version }) ??
    shareImage(process.env.SHARE_IMAGE_URL, { alt: title, version }) ??
    shareImage(s.logoUrl, { alt: title, version });
  return { siteName, title, description, image, version };
}

/** og:locale per store locale. */
const OG_LOCALE: Record<string, string> = { ar: "ar_AR", en: "en_US", he: "he_IL" };

/**
 * openGraph + twitter for a page. A page's openGraph replaces the layout's
 * completely (Next merges metadata shallowly), so every field is set here.
 * `path` (after the locale, "" for home) adds og:url; leave it out when unknown.
 */
export function shareMeta(
  base: StoreShare,
  locale: string,
  page: { title?: string; description?: string; image?: ShareImage | null; path?: string } = {},
): Pick<Metadata, "openGraph" | "twitter"> {
  const title = page.title ?? base.title;
  const description = page.description ?? base.description;
  const image = page.image ?? base.image;
  return {
    openGraph: {
      type: "website",
      siteName: base.siteName,
      title,
      description,
      url: page.path === undefined ? undefined : `${siteUrl()}/${locale}${page.path}`,
      locale: OG_LOCALE[locale] ?? "en_US",
      alternateLocale: Object.entries(OG_LOCALE).filter(([l]) => l !== locale).map(([, v]) => v),
      images: image ? [image] : undefined,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      images: image ? [{ url: image.url, alt: image.alt }] : undefined,
    },
  };
}

/** One line of plain text, cut at a word near `max` chars. */
export function shortText(v: string, max = 120): string {
  const t = v.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).trim()}…`;
}

/** Cloudinary source for the generated icons: the admin favicon if on Cloudinary, else the logo. */
export function iconSource(s: Pick<Settings, "faviconUrl" | "logoUrl">): string | null {
  for (const u of [s.faviconUrl, s.logoUrl]) if (u && isCloudinary(u)) return u;
  return null;
}

/** Square PNG of the store icon (white padding, so it reads on any tab / home screen). */
export function iconPng(src: string, size: number): string {
  return cld(src, `c_pad,b_white,w_${size},h_${size},f_png`);
}

/**
 * favicon.ico (src/app/favicon.ico/route.ts) + icon.png 32×32 + apple-touch-icon 180×180,
 * generated from the store logo / favicon on Cloudinary. A favicon that isn't on
 * Cloudinary (e.g. /custom/favicon.svg) is still used as the icon, as before.
 */
export function storeIcons(s: Pick<Settings, "faviconUrl" | "logoUrl">, version: number): Metadata["icons"] {
  const src = iconSource(s);
  const own = absoluteUrl(s.faviconUrl);
  if (!src && !own) return undefined;
  const icon: { url: string; sizes?: string; type?: string }[] = [{ url: withVersion("/favicon.ico", version), sizes: "32x32" }];
  if (src) icon.push({ url: iconPng(src, 32), sizes: "32x32", type: "image/png" });
  else if (own) icon.push({ url: own });
  return {
    icon,
    shortcut: withVersion("/favicon.ico", version),
    apple: src ? [{ url: iconPng(src, 180), sizes: "180x180", type: "image/png" }] : undefined,
  };
}
