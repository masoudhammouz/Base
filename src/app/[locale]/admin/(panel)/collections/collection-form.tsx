"use client";

import { useActionState } from "react";
import { useLocale } from "next-intl";
import type { Collection } from "@/db/schema";
import { useT } from "@/lib/use-t";
import { Field } from "@/components/ui";
import { FieldError, FormMessage, SubmitButton } from "@/components/form";
import { ImageInput } from "@/components/admin/image-input";
import { AccentColor } from "@/components/admin/accent-color";
import { saveCollection } from "./actions";

export function CollectionForm({ collection, canUpload }: { collection: Collection | null; canUpload: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [state, action] = useActionState(saveCollection, undefined);

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={collection?.id ?? ""} />
      <input type="hidden" name="locale" value={locale} />

      <section className="grid gap-4 rounded-2xl border bg-white p-5 md:grid-cols-2">
        <Field label={t("الاسم (عربي)", "Name (Arabic)")}>
          <input name="nameAr" defaultValue={collection?.nameAr} dir="rtl" className="input" required />
          <FieldError state={state} name="nameAr" />
        </Field>
        <Field label={t("الاسم (إنجليزي)", "Name (English)")}>
          <input name="nameEn" defaultValue={collection?.nameEn} dir="ltr" className="input" required />
          <FieldError state={state} name="nameEn" />
        </Field>
        <Field label={t("الرابط", "Slug")} hint={t("بينعمل لحاله من الاسم الإنجليزي إذا تركته فاضي", "Auto from the English name if empty")}>
          <input name="slug" defaultValue={collection?.slug} dir="ltr" className="input" />
          <FieldError state={state} name="slug" />
        </Field>
        <Field label={t("لون مميز (اختياري)", "Accent color (optional)")} hint={t("بيستخدمه تصميم المتجر لهالمجموعة", "Used by the store design for this collection")}>
          <AccentColor name="accentColor" initial={collection?.accentColor ?? ""} />
          <FieldError state={state} name="accentColor" />
        </Field>
        <Field label={t("الوصف (عربي)", "Description (Arabic)")}>
          <textarea name="descriptionAr" defaultValue={collection?.descriptionAr ?? ""} dir="rtl" rows={2} className="input" />
        </Field>
        <Field label={t("الوصف (إنجليزي)", "Description (English)")}>
          <textarea name="descriptionEn" defaultValue={collection?.descriptionEn ?? ""} dir="ltr" rows={2} className="input" />
        </Field>
        <Field label={t("الصورة (اختياري)", "Image (optional)")} className="md:col-span-2">
          <ImageInput name="imageUrl" defaultValue={collection?.imageUrl} folder="collections" canUpload={canUpload} />
          <FieldError state={state} name="imageUrl" />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={collection?.isActive ?? true} className="size-4" />
          {t("ظاهرة بالمتجر (المجموعة الفاضية بتضل مخفية)", "Visible in store (empty collections stay hidden)")}
        </label>
      </section>

      <div className="flex items-center gap-3">
        <SubmitButton>{collection ? t("حفظ", "Save") : t("إنشاء المجموعة", "Create collection")}</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
