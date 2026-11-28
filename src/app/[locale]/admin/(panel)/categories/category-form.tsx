"use client";

import { useActionState, useState } from "react";
import { useLocale } from "next-intl";
import type { Category, SizeChart } from "@/db/schema";
import { useT } from "@/lib/use-t";
import { Field } from "@/components/ui";
import { FieldError, FormMessage, SubmitButton } from "@/components/form";
import { ImageInput } from "@/components/admin/image-input";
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
function AccentColor({ name, initial }: { name: string; initial: string }) {
  const t = useT();
  const [value, setValue] = useState(initial);
  const valid = /^#[0-9a-fA-F]{6}$/.test(value);
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        value={valid ? value : "#000000"}
        onChange={(e) => setValue(e.target.value)}
        className="h-10 w-14 shrink-0 cursor-pointer rounded border"
        aria-label={t("اختار اللون", "Pick color")}
      />
      <input name={name} value={value} onChange={(e) => setValue(e.target.value)} placeholder={t("بدون", "None")} dir="ltr" className="input font-mono" />
      {value && (
        <button type="button" onClick={() => setValue("")} className="btn-secondary shrink-0">
          {t("بدون", "None")}
        </button>
      )}
    </div>
  );
}

const PRESET_COLUMNS = [
  { key: "chest", labelAr: "الصدر", labelEn: "Chest" },
  { key: "length", labelAr: "الطول", labelEn: "Length" },
  { key: "shoulder", labelAr: "الكتف", labelEn: "Shoulder" },
  { key: "sleeve", labelAr: "الكم", labelEn: "Sleeve" },
  { key: "width", labelAr: "العرض (من إبط لإبط)", labelEn: "Width (pit to pit)" },
  { key: "waist", labelAr: "الوسط (عرض)", labelEn: "Waist (flat)" },
  { key: "hip", labelAr: "الورك", labelEn: "Hip" },
  { key: "thigh", labelAr: "الفخذ العلوي", labelEn: "Thigh" },
  { key: "inseam", labelAr: "طول الرجل", labelEn: "Inseam" },
  { key: "legOpening", labelAr: "عرض الرجل", labelEn: "Leg opening" },
];

function num(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function SizeChartEditor({ chart, onChange, sizes }: { chart: SizeChart; onChange: (c: SizeChart) => void; sizes: string[] }) {
  const t = useT();
  const locale = useLocale();
  const set = (c: Partial<SizeChart>) => onChange({ ...chart, ...c });

  const toggleColumn = (col: (typeof PRESET_COLUMNS)[number]) => {
    const has = chart.columns.some((c) => c.key === col.key);
    set({ columns: has ? chart.columns.filter((c) => c.key !== col.key) : [...chart.columns, col] });
  };

  const updateRow = (i: number, patch: Partial<SizeChart["rows"][number]>) =>
    set({ rows: chart.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  const rangeFields = [
    { key: "heightMin", ar: "طول من", en: "Height from" },
    { key: "heightMax", ar: "طول لـ", en: "Height to" },
    { key: "weightMin", ar: "وزن من", en: "Weight from" },
    { key: "weightMax", ar: "وزن لـ", en: "Weight to" },
  ] as const;

  return (
    <section className="space-y-4 rounded-2xl border bg-white p-5">
      <div>
        <h2 className="font-semibold">{t("جدول المقاسات ومساعد المقاس", "Size chart & size assistant")}</h2>
        <p className="text-sm text-neutral-500">
          {t(
            "القياسات بالسنتيمتر بتطلع للزبون كدليل مقاسات. ونطاقات الطول (سم) والوزن (كغ) بيستخدمها مساعد اختيار المقاس.",
            "Measurements (cm) show as the size guide. Height (cm) / weight (kg) ranges power the size assistant.",
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PRESET_COLUMNS.map((c) => {
          const on = chart.columns.some((x) => x.key === c.key);
          return (
            <button
              type="button"
              key={c.key}
              onClick={() => toggleColumn(c)}
              className={`rounded-full border px-3 py-1 text-sm ${on ? "border-primary bg-primary text-white" : "bg-white"}`}
            >
              {locale === "ar" ? c.labelAr : c.labelEn}
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-xs text-neutral-500">
            <tr>
              <th className="p-1 text-start">{t("المقاس", "Size")}</th>
              {chart.columns.map((c) => (
                <th key={c.key} className="p-1 text-start">
                  {locale === "ar" ? c.labelAr : c.labelEn}
                </th>
              ))}
              {rangeFields.map((f) => (
                <th key={f.key} className="p-1 text-start text-primary">
                  {t(f.ar, f.en)}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {chart.rows.map((r, i) => (
              <tr key={i}>
                <td className="p-1">
                  <input value={r.size} onChange={(e) => updateRow(i, { size: e.target.value })} className="input w-20" dir="ltr" />
                </td>
                {chart.columns.map((c) => (
                  <td key={c.key} className="p-1">
                    <input
                      type="number"
                      value={r.values[c.key] ?? ""}
                      onChange={(e) => updateRow(i, { values: { ...r.values, [c.key]: num(e.target.value) } })}
                      className="input w-20"
                    />
                  </td>
                ))}
                {rangeFields.map((f) => (
                  <td key={f.key} className="p-1">
                    <input
                      type="number"
                      value={r[f.key] ?? ""}
                      onChange={(e) => updateRow(i, { [f.key]: num(e.target.value) })}
                      className="input w-20 border-primary/30"
                    />
                  </td>
                ))}
                <td className="p-1">
                  <button type="button" onClick={() => set({ rows: chart.rows.filter((_, j) => j !== i) })} className="text-red-600">
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" onClick={() => set({ rows: [...chart.rows, { size: "", values: {} }] })}>
          {t("+ صف", "+ Row")}
        </button>
        {sizes.length > 0 && chart.rows.length === 0 && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => set({ rows: sizes.map((s) => ({ size: s, values: {} })) })}
          >
            {t("عبّي المقاسات الأساسية", "Fill standard sizes")}
          </button>
        )}
      </div>
    </section>
  );
}
