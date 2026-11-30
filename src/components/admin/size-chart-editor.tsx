"use client";

/**
 * Size chart editor (admin): measurement columns, body ranges for the size
 * assistant (height cm / weight kg), an optional age column and a note.
 * Used on categories and on products (per-product override).
 */
import { useLocale } from "next-intl";
import type { SizeChart } from "@/db/schema";
import { useT } from "@/lib/use-t";

const PRESET_COLUMNS = [
  { key: "chest", labelAr: "الصدر", labelEn: "Chest" },
  { key: "length", labelAr: "الطول", labelEn: "Length" },
  { key: "halfChest", labelAr: "نصف الصدر", labelEn: "½ Chest" },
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

export function SizeChartEditor({ chart, onChange, sizes }: { chart: SizeChart; onChange: (c: SizeChart) => void; sizes: string[] }) {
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
              <th className="p-1 text-start">{t("العمر (للعرض)", "Age (display)")}</th>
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
                <td className="p-1">
                  <input value={r.age ?? ""} onChange={(e) => updateRow(i, { age: e.target.value.trim() ? e.target.value.slice(0, 20) : null })} placeholder="2–3" className="input w-20" dir="ltr" />
                </td>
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

      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t("ملاحظة تحت الجدول (عربي)", "Note under the chart (Arabic)")}</span>
          <input value={chart.noteAr ?? ""} onChange={(e) => set({ noteAr: e.target.value.slice(0, 300) || null })} dir="rtl" className="input" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t("ملاحظة تحت الجدول (إنجليزي)", "Note under the chart (English)")}</span>
          <input value={chart.noteEn ?? ""} onChange={(e) => set({ noteEn: e.target.value.slice(0, 300) || null })} dir="ltr" className="input" />
        </label>
      </div>
      <p className="text-xs text-neutral-500">
        {t(
          "الصفوف بالترتيب من الأصغر للأكبر. جدول بدون أوزان = حسب الطول بس (للأطفال). خانة العمر للعرض بس.",
          "Rows go from the smallest size to the largest. No weights = height only (kids). Age is for display only.",
        )}
      </p>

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
