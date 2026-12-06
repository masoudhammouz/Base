"use client";

import { useActionState, useState } from "react";
import { useLocale } from "next-intl";
import type { Category, SizeChart } from "@/db/schema";
import { useT } from "@/lib/use-t";
import { Field } from "@/components/ui";
import { FieldError, FormMessage, SubmitButton } from "@/components/form";
import { ImageInput } from "@/components/admin/image-input";
import { AccentColor } from "@/components/admin/accent-color";
import { SizeChartEditor } from "@/components/admin/size-chart-editor";
import { saveCategory } from "./actions";

type Parent = { id: number; nameAr: string; nameEn: string };

export function CategoryForm({
  category,
  parents,
  sizes,
  canUpload,
}: {
  category: Category | null;
  parents: Parent[];
  sizes: string[];
  canUpload: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const [state, action] = useActionState(saveCategory, undefined);
  const [chart, setChart] = useState<SizeChart>(category?.sizeChart ?? { columns: [], rows: [] });

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={category?.id ?? ""} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="sizeChart" value={JSON.stringify(chart)} />

      <section className="grid gap-4 rounded-2xl border bg-white p-5 md:grid-cols-2">
        <Field label={t("الاسم (عربي)", "Name (Arabic)")}>
          <input name="nameAr" defaultValue={category?.nameAr} dir="rtl" className="input" required />
          <FieldError state={state} name="nameAr" />
        </Field>
        <Field label={t("الاسم (إنجليزي)", "Name (English)")}>
          <input name="nameEn" defaultValue={category?.nameEn} dir="ltr" className="input" required />
          <FieldError state={state} name="nameEn" />
        </Field>
        <Field label={t("الرابط", "Slug")} hint={t("بينعمل لحاله من الاسم الإنجليزي إذا تركته فاضي", "Auto from the English name if empty")}>
          <input name="slug" defaultValue={category?.slug} dir="ltr" className="input" />
        </Field>
        <Field label={t("التصنيف الأب", "Parent category")}>
          <select name="parentId" defaultValue={category?.parentId ?? ""} className="input">
            <option value="">{t("— رئيسي —", "— Top level —")}</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {locale === "ar" ? p.nameAr : p.nameEn}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("الوصف (عربي)", "Description (Arabic)")}>
          <textarea name="descriptionAr" defaultValue={category?.descriptionAr ?? ""} dir="rtl" rows={2} className="input" />
        </Field>
        <Field label={t("الوصف (إنجليزي)", "Description (English)")}>
          <textarea name="descriptionEn" defaultValue={category?.descriptionEn ?? ""} dir="ltr" rows={2} className="input" />
        </Field>
        <Field label={t("الاسم (عبري، اختياري)", "Name (Hebrew, optional)")} hint={t("إذا فاضي بيبيّن الاسم العربي", "Empty → the Arabic name is shown")}>
          <input name="nameHe" defaultValue={category?.nameHe ?? ""} dir="rtl" lang="he" className="input" />
        </Field>
        <Field label={t("الوصف (عبري، اختياري)", "Description (Hebrew, optional)")}>
          <textarea name="descriptionHe" defaultValue={category?.descriptionHe ?? ""} dir="rtl" lang="he" rows={2} className="input" />
        </Field>
        <Field label={t("الصورة", "Image")} className="md:col-span-2">
          <ImageInput name="imageUrl" defaultValue={category?.imageUrl} folder="categories" canUpload={canUpload} />
          <FieldError state={state} name="imageUrl" />
        </Field>
        <Field label={t("لون مميز (اختياري)", "Accent color (optional)")} hint={t("بيستخدمه تصميم المتجر لهالتصنيف", "Used by the store design for this category")}>
          <AccentColor name="accentColor" initial={category?.accentColor ?? ""} />
          <FieldError state={state} name="accentColor" />
        </Field>
        <Field label={t("الترتيب", "Sort order")}>
          <input name="sortOrder" type="number" min={0} defaultValue={category?.sortOrder ?? 0} className="input" />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={category?.isActive ?? true} className="size-4" />
          {t("ظاهر بالمتجر", "Visible in store")}
        </label>
      </section>

      <SizeChartEditor chart={chart} onChange={setChart} sizes={sizes} />

      <div className="sticky bottom-0 flex items-center gap-3 border-t bg-neutral-50/90 py-4 backdrop-blur">
        <SubmitButton />
        <FormMessage state={state} />
      </div>
    </form>
  );
}

/** Optional hex color: picker + text, with "none". */
