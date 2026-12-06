"use client";

import { useActionState } from "react";
import { useLocale } from "next-intl";
import type { Product } from "@/db/schema";
import { useT } from "@/lib/use-t";
import { Field } from "@/components/ui";
import { FieldError, FormMessage, SubmitButton } from "@/components/form";
import { saveProduct } from "./actions";

type Cat = { id: number; nameAr: string; nameEn: string; parentId: number | null };
type Col = { id: number; nameAr: string; nameEn: string; isActive: boolean };

export function ProductForm({
  product,
  categories,
  collections = [],
  collectionIds = [],
}: {
  product: Product | null;
  categories: Cat[];
  /** All collections (admin order). The picker is hidden when there are none. */
  collections?: Col[];
  collectionIds?: number[];
}) {
  const t = useT();
  const locale = useLocale();
  const [state, action] = useActionState(saveProduct, undefined);
  const name = (c: Cat) => (locale === "ar" ? c.nameAr : c.nameEn);
  const parents = categories.filter((c) => !c.parentId);

  return (
    <form action={action} className="space-y-4 rounded-2xl border bg-white p-5">
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <input type="hidden" name="locale" value={locale} />

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t("الاسم (عربي)", "Name (Arabic)")}>
          <input name="nameAr" defaultValue={product?.nameAr} dir="rtl" className="input" required />
          <FieldError state={state} name="nameAr" />
        </Field>
        <Field label={t("الاسم (إنجليزي)", "Name (English)")}>
          <input name="nameEn" defaultValue={product?.nameEn} dir="ltr" className="input" required />
          <FieldError state={state} name="nameEn" />
        </Field>
        <Field label={t("الوصف (عربي)", "Description (Arabic)")}>
          <textarea name="descriptionAr" defaultValue={product?.descriptionAr ?? ""} dir="rtl" rows={4} className="input" />
        </Field>
        <Field label={t("الوصف (إنجليزي)", "Description (English)")}>
          <textarea name="descriptionEn" defaultValue={product?.descriptionEn ?? ""} dir="ltr" rows={4} className="input" />
        </Field>
        <Field label={t("الاسم (عبري، اختياري)", "Name (Hebrew, optional)")} hint={t("إذا فاضي بيبيّن الاسم العربي", "Empty → the Arabic name is shown")}>
          <input name="nameHe" defaultValue={product?.nameHe ?? ""} dir="rtl" lang="he" className="input" />
        </Field>
        <Field label={t("الوصف (عبري، اختياري)", "Description (Hebrew, optional)")}>
          <textarea name="descriptionHe" defaultValue={product?.descriptionHe ?? ""} dir="rtl" lang="he" rows={4} className="input" />
        </Field>
        <Field label={t("التصنيف", "Category")}>
          <select name="categoryId" defaultValue={product?.categoryId ?? ""} className="input">
            <option value="">—</option>
            {parents.map((p) => (
              <optgroup key={p.id} label={name(p)}>
                <option value={p.id}>{name(p)}</option>
                {categories
                  .filter((c) => c.parentId === p.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      ↳ {name(c)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label={t("الحالة", "Status")}>
          <select name="status" defaultValue={product?.status ?? "draft"} className="input">
            <option value="draft">{t("مسودة (مخفي)", "Draft (hidden)")}</option>
            <option value="active">{t("منشور", "Active")}</option>
            <option value="archived">{t("مؤرشف", "Archived")}</option>
          </select>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("سعر البيع", "Price")}>
          <input name="price" defaultValue={product?.price ?? ""} inputMode="decimal" className="input" required />
          <FieldError state={state} name="price" />
        </Field>
        <Field label={t("السعر قبل الخصم", "Compare-at price")} hint={t("للعرض فقط (بيبين مشطوب). للتخفيض الحقيقي استخدم صفحة التخفيضات.", "Display only (shown crossed-out). For a real discount use the Sales page.")}>
          <input name="compareAtPrice" defaultValue={product?.compareAtPrice ?? ""} inputMode="decimal" className="input" />
          <FieldError state={state} name="compareAtPrice" />
        </Field>
        <Field label={t("سعر التكلفة", "Cost price")} hint={t("للأرباح، ما بيبين للزبون", "For profit reports only")}>
          <input name="costPrice" defaultValue={product?.costPrice ?? ""} inputMode="decimal" className="input" />
          <FieldError state={state} name="costPrice" />
        </Field>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t("معلومات الموديل (عربي)", "Model info (Arabic)")} hint={t("مثلاً: الموديل طوله 180 سم ولابس L", "e.g. الموديل طوله 180 سم ولابس L")}>
          <input name="modelInfoAr" defaultValue={product?.modelInfoAr ?? ""} dir="rtl" className="input" />
        </Field>
        <Field label={t("معلومات الموديل (إنجليزي)", "Model info (English)")} hint="Model is 180 cm wearing L">
          <input name="modelInfoEn" defaultValue={product?.modelInfoEn ?? ""} dir="ltr" className="input" />
        </Field>
        <Field label={t("رابط الفيديو (اختياري)", "Video URL (optional)")} hint="mp4">
          <input name="videoUrl" defaultValue={product?.videoUrl ?? ""} dir="ltr" className="input" />
          <FieldError state={state} name="videoUrl" />
        </Field>
        <Field label={t("رابط المنتج", "Slug")} hint={t("بينعمل لحاله إذا فاضي", "Auto if empty")}>
          <input name="slug" defaultValue={product?.slug ?? ""} dir="ltr" className="input" />
        </Field>
      </div>

      {collections.length > 0 && (
        <fieldset>
          <input type="hidden" name="collectionsField" value="1" />
          <legend className="mb-2 text-sm font-medium">{t("المجموعات (مواسم، إصدارات…)", "Collections (seasons, drops…)")}</legend>
          <div className="flex flex-wrap gap-2">
            {collections.map((c) => (
              <label
                key={c.id}
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40"
              >
                <input type="checkbox" name="collectionIds" value={c.id} defaultChecked={collectionIds.includes(c.id)} className="size-4" />
                {locale === "ar" ? c.nameAr : c.nameEn}
                {!c.isActive && <span className="text-xs text-neutral-400">({t("مخفية", "hidden")})</span>}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isFeatured" defaultChecked={product?.isFeatured} className="size-4" />
        {t("منتج مميز (بيطلع بالرئيسية)", "Featured (shown on home page)")}
      </label>

      <div className="flex items-center gap-3 border-t pt-4">
        <SubmitButton>{product ? t("حفظ", "Save") : t("إنشاء المنتج", "Create product")}</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
