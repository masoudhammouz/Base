import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePageUser, requireUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { tr } from "@/lib/t";
import { formDataObject, slugify } from "@/lib/utils";
import { Field, PageHeader } from "@/components/ui";
import { ConfirmForm, ActionForm } from "@/components/form";

const PageSchema = z.object({
  id: z.string().optional(),
  slug: z.string().trim().max(120),
  titleAr: z.string().trim().min(1).max(200),
  titleEn: z.string().trim().min(1).max(200),
  bodyAr: z.string().max(20000),
  bodyEn: z.string().max(20000),
  sortOrder: z.coerce.number().int().default(0),
  showInFooter: z.string().optional(),
  isActive: z.string().optional(),
  locale: z.string(),
});

async function savePage(fd: FormData) {
  "use server";
  await requireUser("admin");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const d = PageSchema.safeParse(formDataObject(fd));
  if (!d.success) redirect(`/${locale}/admin/pages/${fd.get("id") || "new"}?error=1`);
  const v = d.data;
  const slug = slugify(v.slug || v.titleEn);
  const values = {
    slug,
    titleAr: v.titleAr,
    titleEn: v.titleEn,
    bodyAr: v.bodyAr,
    bodyEn: v.bodyEn,
    sortOrder: v.sortOrder,
    showInFooter: v.showInFooter === "on",
    isActive: v.isActive === "on",
  };
  const clash = await db.query.pages.findFirst({ where: eq(schema.pages.slug, slug) });
  if (clash && String(clash.id) !== v.id) redirect(`/${locale}/admin/pages/${v.id || "new"}?error=slug`);
  if (v.id) await db.update(schema.pages).set(values).where(eq(schema.pages.id, Number(v.id)));
  else await db.insert(schema.pages).values(values);
  invalidate("content");
  redirect(`/${locale}/admin/pages`);
}

async function deletePage(fd: FormData) {
  "use server";
  await requireUser("admin");
  await db.delete(schema.pages).where(eq(schema.pages.id, Number(fd.get("id"))));
  invalidate("content");
  redirect(`/${fd.get("locale") === "en" ? "en" : "ar"}/admin/pages`);
}

export default async function EditPage({ params, searchParams }: PageProps<"/[locale]/admin/pages/[id]">) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const p = id === "new" ? null : await db.query.pages.findFirst({ where: eq(schema.pages.id, Number(id)) });
  if (id !== "new" && !p) notFound();

  return (
    <div className="max-w-4xl">
      <PageHeader
        title={p ? t("تعديل صفحة", "Edit page") : t("صفحة جديدة", "New page")}
        actions={
          p && (
            <ConfirmForm action={deletePage} confirmText={t("حذف الصفحة؟", "Delete page?")}>
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="locale" value={locale} />
              <button className="btn-secondary text-red-600">{t("حذف", "Delete")}</button>
            </ConfirmForm>
          )
        }
      />
      {sp.error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error === "slug" ? t("الرابط مستخدم", "URL already used") : t("العنوان مطلوب باللغتين", "Title required in both languages")}</p>}
      <ActionForm action={savePage} className="space-y-4 rounded-2xl border bg-white p-5">
        <input type="hidden" name="id" value={p?.id ?? ""} />
        <input type="hidden" name="locale" value={locale} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("العنوان (عربي)", "Title (Arabic)")}>
            <input name="titleAr" defaultValue={p?.titleAr} required className="input" />
          </Field>
          <Field label={t("العنوان (إنجليزي)", "Title (English)")}>
            <input name="titleEn" defaultValue={p?.titleEn} required dir="ltr" className="input" />
          </Field>
          <Field label={t("المحتوى (عربي)", "Content (Arabic)")}>
            <textarea name="bodyAr" defaultValue={p?.bodyAr} rows={12} className="input" />
          </Field>
          <Field label={t("المحتوى (إنجليزي)", "Content (English)")}>
            <textarea name="bodyEn" defaultValue={p?.bodyEn} rows={12} dir="ltr" className="input" />
          </Field>
          <Field label={t("الرابط", "URL slug")}>
            <input name="slug" defaultValue={p?.slug} dir="ltr" className="input" />
          </Field>
          <Field label={t("الترتيب", "Order")}>
            <input name="sortOrder" type="number" defaultValue={p?.sortOrder ?? 0} className="input" />
          </Field>
        </div>
        <div className="flex gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="showInFooter" defaultChecked={p?.showInFooter ?? true} />
            {t("تظهر بأسفل الموقع", "Show in footer")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="isActive" defaultChecked={p?.isActive ?? true} />
            {t("منشورة", "Published")}
          </label>
        </div>
        <button className="btn-primary">{t("حفظ", "Save")}</button>
      </ActionForm>
    </div>
  );
}
