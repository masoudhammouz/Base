import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePageUser, requireUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { cloudinaryConfigured } from "@/lib/cloudinary";
import { tr } from "@/lib/t";
import { formDataObject } from "@/lib/utils";
import { Field, PageHeader } from "@/components/ui";
import { ConfirmForm, ActionForm } from "@/components/form";
import { ImageInput } from "@/components/admin/image-input";

const url = z
  .string()
  .trim()
  .refine((v) => v === "" || /^https?:\/\//.test(v) || v.startsWith("/"));
const BannerSchema = z.object({
  id: z.string().optional(),
  titleAr: z.string().trim().max(160),
  titleEn: z.string().trim().max(160),
  subtitleAr: z.string().trim().max(255),
  subtitleEn: z.string().trim().max(255),
  imageDesktop: z.string().trim().regex(/^https?:\/\//),
  imageMobile: url,
  linkUrl: url,
  sortOrder: z.coerce.number().int().default(0),
  startsAt: z.string(),
  endsAt: z.string(),
  isActive: z.string().optional(),
  locale: z.string(),
});

async function saveBanner(fd: FormData) {
  "use server";
  await requireUser("admin");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const d = BannerSchema.safeParse(formDataObject(fd));
  if (!d.success) redirect(`/${locale}/admin/banners/${fd.get("id") || "new"}?error=1`);
  const v = d.data;
  const values = {
    titleAr: v.titleAr || null,
    titleEn: v.titleEn || null,
    subtitleAr: v.subtitleAr || null,
    subtitleEn: v.subtitleEn || null,
    imageDesktop: v.imageDesktop,
    imageMobile: v.imageMobile || null,
    linkUrl: v.linkUrl || null,
    sortOrder: v.sortOrder,
    startsAt: v.startsAt ? new Date(v.startsAt) : null,
    endsAt: v.endsAt ? new Date(v.endsAt) : null,
    isActive: v.isActive === "on",
  };
  if (v.id) await db.update(schema.banners).set(values).where(eq(schema.banners.id, Number(v.id)));
  else await db.insert(schema.banners).values(values);
  invalidate("content");
  redirect(`/${locale}/admin/banners`);
}

async function deleteBanner(fd: FormData) {
  "use server";
  await requireUser("admin");
  await db.delete(schema.banners).where(eq(schema.banners.id, Number(fd.get("id"))));
  invalidate("content");
  redirect(`/${fd.get("locale") === "en" ? "en" : "ar"}/admin/banners`);
}

export default async function BannerPage({ params, searchParams }: PageProps<"/[locale]/admin/banners/[id]">) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const b = id === "new" ? null : await db.query.banners.findFirst({ where: eq(schema.banners.id, Number(id)) });
  if (id !== "new" && !b) notFound();
  const canUpload = cloudinaryConfigured();
  const dt = (x: Date | null | undefined) => (x ? new Date(x).toISOString().slice(0, 16) : "");

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={b ? t("تعديل بنر", "Edit banner") : t("بنر جديد", "New banner")}
        actions={
          b && (
            <ConfirmForm action={deleteBanner} confirmText={t("حذف البنر؟", "Delete banner?")}>
              <input type="hidden" name="id" value={b.id} />
              <input type="hidden" name="locale" value={locale} />
              <button className="btn-secondary text-red-600">{t("حذف", "Delete")}</button>
            </ConfirmForm>
          )
        }
      />
      {sp.error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("صورة الكمبيوتر مطلوبة والروابط لازم تكون صحيحة", "Desktop image is required and links must be valid")}</p>}
      <ActionForm action={saveBanner} className="space-y-4 rounded-2xl border bg-white p-5">
        <input type="hidden" name="id" value={b?.id ?? ""} />
        <input type="hidden" name="locale" value={locale} />
        <Field label={t("صورة الكمبيوتر (عرضية 21:9) *", "Desktop image (wide 21:9) *")}>
          <ImageInput name="imageDesktop" defaultValue={b?.imageDesktop} folder="banners" canUpload={canUpload} />
        </Field>
        <Field label={t("صورة الموبايل (طولية 4:5)", "Mobile image (portrait 4:5)")}>
          <ImageInput name="imageMobile" defaultValue={b?.imageMobile} folder="banners" canUpload={canUpload} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("العنوان (عربي)", "Title (Arabic)")}>
            <input name="titleAr" defaultValue={b?.titleAr ?? ""} className="input" />
          </Field>
          <Field label={t("العنوان (إنجليزي)", "Title (English)")}>
            <input name="titleEn" defaultValue={b?.titleEn ?? ""} dir="ltr" className="input" />
          </Field>
          <Field label={t("نص فرعي (عربي)", "Subtitle (Arabic)")}>
            <input name="subtitleAr" defaultValue={b?.subtitleAr ?? ""} className="input" />
          </Field>
          <Field label={t("نص فرعي (إنجليزي)", "Subtitle (English)")}>
            <input name="subtitleEn" defaultValue={b?.subtitleEn ?? ""} dir="ltr" className="input" />
          </Field>
          <Field label={t("الرابط عند الكبس", "Link")} hint={t("مثلاً /c/hoodies أو /sale", "e.g. /c/hoodies or /sale")}>
            <input name="linkUrl" defaultValue={b?.linkUrl ?? ""} dir="ltr" className="input" />
          </Field>
          <Field label={t("الترتيب", "Order")}>
            <input name="sortOrder" type="number" defaultValue={b?.sortOrder ?? 0} className="input" />
          </Field>
          <Field label={t("يبدأ (اختياري)", "Starts (optional)")}>
            <input name="startsAt" type="datetime-local" defaultValue={dt(b?.startsAt)} className="input" />
          </Field>
          <Field label={t("ينتهي (اختياري)", "Ends (optional)")}>
            <input name="endsAt" type="datetime-local" defaultValue={dt(b?.endsAt)} className="input" />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={b?.isActive ?? true} />
          {t("ظاهر", "Visible")}
        </label>
        <button className="btn-primary">{t("حفظ", "Save")}</button>
      </ActionForm>
    </div>
  );
}
