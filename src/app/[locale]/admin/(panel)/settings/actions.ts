"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { AuthError, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { invalidate } from "@/lib/cache";
import { FONTS, normalizeHomeSections, RADII, THEME_MODES } from "@/lib/theme";
import { normalizeCustomOptions } from "@/lib/custom-options";
import { isUrlOrPath } from "@/lib/site-url";

export type SettingsState =
  | { ok: true; at: number }
  | { ok: false; error: "invalid" | "forbidden" | "generic"; fields?: string[] }
  | undefined;

const optionalText = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === "" ? null : v));
const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\//i.test(v), "url")
  .transform((v) => (v === "" ? null : v));
/** Full URL or a path on this site ("/custom/favicon.svg"). */
const optionalUrlOrPath = z
  .string()
  .trim()
  .max(500)
  .refine(isUrlOrPath, "url")
  .transform((v) => (v === "" ? null : v));
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const phone = z
  .string()
  .trim()
  .max(32)
  .refine((v) => v === "" || /^\+?[0-9\s-]{6,20}$/.test(v), "phone")
  .transform((v) => (v === "" ? null : v));

/** Link-preview text: saved to share_settings, a side table (src/db/schema.ts). */
const ShareSchema = z.object({
  shareTitleAr: optionalText(120).optional(),
  shareTitleEn: optionalText(120).optional(),
  shareDescriptionAr: optionalText(300).optional(),
  shareDescriptionEn: optionalText(300).optional(),
});

const SettingsSchema = z.object({
  storeNameAr: z.string().trim().min(1).max(120),
  storeNameEn: z.string().trim().min(1).max(120),
  taglineAr: optionalText(255),
  taglineEn: optionalText(255),
  logoUrl: optionalUrl,
  faviconUrl: optionalUrlOrPath,
  ogImageUrl: optionalUrlOrPath,
  primaryColor: hex,
  accentColor: hex,
  fontFamily: z.enum(FONTS),
  radius: z.enum(RADII),
  homeSections: z
    .string()
    .max(2000)
    .transform((v, ctx) => {
      try {
        return normalizeHomeSections(JSON.parse(v));
      } catch {
        ctx.addIssue({ code: "custom", message: "homeSections" });
        return z.NEVER;
      }
    }),
  showSizeAssistant: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true"),
  themeDefault: z.enum(THEME_MODES),
  themeToggle: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true"),
  customOptions: z
    .string()
    .max(2000)
    .optional()
    .transform((v, ctx) => {
      try {
        return normalizeCustomOptions(v ? JSON.parse(v) : {});
      } catch {
        ctx.addIssue({ code: "custom", message: "customOptions" });
        return z.NEVER;
      }
    }),
  phone,
  whatsapp: phone,
  email: z
    .string()
    .trim()
    .max(160)
    .refine((v) => v === "" || z.email().safeParse(v).success, "email")
    .transform((v) => (v === "" ? null : v)),
  addressAr: optionalText(500),
  addressEn: optionalText(500),
  instagramUrl: optionalUrl,
  facebookUrl: optionalUrl,
  tiktokUrl: optionalUrl,
  currencyCode: z.enum(["ILS", "JOD", "USD", "EUR"]),
  lowStockThreshold: z.coerce.number().int().min(0).max(1000),
  exchangeDays: z.coerce.number().int().min(0).max(60),
  metaPixelId: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{5,20}$/.test(v), "pixel")
    .transform((v) => (v === "" ? null : v)),
  gaMeasurementId: z
    .string()
    .trim()
    .refine((v) => v === "" || /^G-[A-Z0-9]{4,20}$/.test(v), "ga")
    .transform((v) => (v === "" ? null : v)),
});

export async function saveSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  let me: Awaited<ReturnType<typeof requireUser>>;
  try {
    me = await requireUser("admin");
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: "forbidden" };
    throw e;
  }

  const input = Object.fromEntries(formData);
  const parsed = SettingsSchema.safeParse(input);
  const parsedShare = ShareSchema.safeParse(input);
  if (!parsed.success || !parsedShare.success) {
    const issues = [...(parsed.error?.issues ?? []), ...(parsedShare.error?.issues ?? [])];
    return { ok: false, error: "invalid", fields: issues.map((i) => String(i.path[0])) };
  }

  try {
    await db
      .insert(schema.settings)
      .values({ id: 1, ...parsed.data })
      .onConflictDoUpdate({ target: schema.settings.id, set: parsed.data });
  } catch (e) {
    console.error("saveSettings failed", e);
    return { ok: false, error: "generic" };
  }

  const sh = parsedShare.data;
  const share = { titleAr: sh.shareTitleAr ?? null, titleEn: sh.shareTitleEn ?? null, descriptionAr: sh.shareDescriptionAr ?? null, descriptionEn: sh.shareDescriptionEn ?? null };
  try {
    await db.insert(schema.shareSettings).values({ id: 1, ...share }).onConflictDoUpdate({ target: schema.shareSettings.id, set: share });
  } catch (e) {
    // Table not migrated yet: the rest is saved; only report it when share text was actually entered.
    console.error("saveSettings: share settings failed", e);
    if (Object.values(share).some(Boolean)) {
      invalidate("settings");
      return { ok: false, error: "generic" };
    }
  }

  // Store name, colors and contact info appear on every page.
  invalidate("settings");
  revalidatePath("/", "layout");
  // Which settings changed is not listed (values may include contact details); who and when is.
  audit("admin.settings.saved", { by: me.email });
  return { ok: true, at: Date.now() };
}

