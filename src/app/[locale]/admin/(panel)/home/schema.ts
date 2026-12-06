/* Validation + mapping for admin → Home page. Pure (no DB, no auth), so it can be tested on its own. */
import { z } from "zod";
import { fromLocalInput } from "@/lib/tz";
import { MAX_ANNOUNCEMENTS, MAX_FEATURED_CATEGORIES, MAX_FEATURED_PRODUCTS } from "@/lib/home-content";

/** A JSON string field holding a list, validated with `item`. */
const jsonList = <T extends z.ZodType>(item: T, max: number) =>
  z
    .string()
    .max(20000)
    .default("[]")
    .transform((v, ctx) => {
      try {
        const parsed = z.array(item).max(max).safeParse(JSON.parse(v || "[]"));
        if (parsed.success) return parsed.data as z.infer<T>[];
      } catch {}
      ctx.addIssue({ code: "custom", message: "قائمة غير صحيحة / Invalid list" });
      return z.NEVER;
    });

const text = (max: number) => z.string().trim().max(max).default("");
/** "" | "/path" | "https://…" (same rule as other admin links). */
const link = z
  .string()
  .trim()
  .max(1000)
  .default("")
  .refine((v) => v === "" || /^https?:\/\//i.test(v) || (v.startsWith("/") && !v.startsWith("//")), "رابط غير صحيح / Invalid URL");
const id = z.number().int().positive();

export const HomeSchema = z.object({
  announcements: jsonList(z.object({ ar: z.string().trim().max(200), en: z.string().trim().max(200) }), MAX_ANNOUNCEMENTS),
  announcementEnabled: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true" || v === "1"),
  heroTitleAr: text(160),
  heroTitleEn: text(160),
  heroSubtitleAr: text(300),
  heroSubtitleEn: text(300),
  heroImage: link,
  heroPrimaryTextAr: text(60),
  heroPrimaryTextEn: text(60),
  heroPrimaryLink: link,
  heroSecondaryTextAr: text(60),
  heroSecondaryTextEn: text(60),
  heroSecondaryLink: link,
  featuredProductIds: jsonList(id, MAX_FEATURED_PRODUCTS),
  featuredCategoryIds: jsonList(id, MAX_FEATURED_CATEGORIES),
  countdownTitleAr: text(160),
  countdownTitleEn: text(160),
  countdownEndsAt: z.string().trim().max(40).default(""),
  countdownLink: link,
  countdownImage: link,
  saleEnabled: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true" || v === "1"),
  saleNameAr: text(60),
  saleNameEn: text(60),
  saleNameHe: text(60),
  saleSubtitleAr: text(120),
  saleSubtitleEn: text(120),
  saleSubtitleHe: text(120),
});

export class HomeInputError extends Error {}

/** Parsed form → sale_campaign columns (empty text → null = default name / no subtitle). */
export function toSaleCampaignValues(d: z.infer<typeof HomeSchema>) {
  return {
    enabled: d.saleEnabled,
    nameAr: d.saleNameAr || null,
    nameEn: d.saleNameEn || null,
    nameHe: d.saleNameHe || null,
    subtitleAr: d.saleSubtitleAr || null,
    subtitleEn: d.saleSubtitleEn || null,
    subtitleHe: d.saleSubtitleHe || null,
  };
}

/** Parsed form → settings columns. Throws HomeInputError on a bad date. */
export function toHomeValues(d: z.infer<typeof HomeSchema>) {
  const announcements = d.announcements.filter((m) => m.ar || m.en);
  let endsAt = "";
  if (d.countdownEndsAt) {
    // Typed in Palestine time (the store's time zone).
    const at = fromLocalInput(d.countdownEndsAt);
    if (!at) throw new HomeInputError("تاريخ العدّ التنازلي غير صحيح / Invalid countdown date");
    endsAt = at.toISOString();
  }
  return {
    announcements,
    announcementEnabled: d.announcementEnabled,
    // Keep the legacy single field = first message (older readers still work).
    announcementAr: announcements[0]?.ar || null,
    announcementEn: announcements[0]?.en || null,
    hero: {
      titleAr: d.heroTitleAr,
      titleEn: d.heroTitleEn,
      subtitleAr: d.heroSubtitleAr,
      subtitleEn: d.heroSubtitleEn,
      image: d.heroImage,
      primaryTextAr: d.heroPrimaryTextAr,
      primaryTextEn: d.heroPrimaryTextEn,
      primaryLink: d.heroPrimaryLink,
      secondaryTextAr: d.heroSecondaryTextAr,
      secondaryTextEn: d.heroSecondaryTextEn,
      secondaryLink: d.heroSecondaryLink,
    },
    featuredProductIds: [...new Set(d.featuredProductIds)],
    featuredCategoryIds: [...new Set(d.featuredCategoryIds)],
    countdown: { titleAr: d.countdownTitleAr, titleEn: d.countdownTitleEn, endsAt, link: d.countdownLink, image: d.countdownImage },
  };
}
