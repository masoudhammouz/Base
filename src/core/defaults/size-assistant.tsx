"use client";

/**
 * Base look of the SizeAssistant slot: a sheet (bottom on phones, centred on
 * desktop) with two tabs — "Find my size" and "Size chart". Everything it
 * shows comes in through SizeAssistantProps; it never computes a size itself.
 */
import { useState } from "react";
import type { SizeAssistantProps } from "@/core/custom-types";
import { tr } from "@/lib/t";
import { adviceText, chartHasHeights, chartHasWeights, type Fit } from "@/lib/size-assistant";
import { byLocale } from "@/lib/localized";

export function DefaultSizeAssistant(p: SizeAssistantProps) {
  const t = tr(p.locale);
  const [tab, setTab] = useState(p.assistantEnabled ? p.view : "guide");
  const filled = (!p.needsHeight || !!p.profile.height) && (!p.needsWeight || !!p.profile.weight);
  // A saved profile shows the answer right away; «غيّر» opens the inputs.
  const [editing, setEditing] = useState(!filled);
  const a = p.advice;
  const text = a ? adviceText(a, t) : null;
  const fitLabel: Record<Fit, string> = { tight: t("ضيقة", "Tight"), regular: t("عادية", "Regular"), loose: t("واسعة", "Loose") };
  const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.min(300, Number(v) || 0)) || null);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={p.onClose}>
      <div role="dialog" aria-modal="true" aria-label={t("المقاس", "Size")} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div className="flex gap-1 rounded-lg bg-neutral-100 p-1 text-sm">
            {p.assistantEnabled && (
              <button type="button" onClick={() => setTab("assistant")} className={`rounded-md px-3 py-1.5 ${tab === "assistant" ? "bg-white font-semibold shadow-sm" : ""}`}>
                {t("ساعدني أختار", "Find my size")}
              </button>
            )}
            <button type="button" onClick={() => setTab("guide")} className={`rounded-md px-3 py-1.5 ${tab === "guide" ? "bg-white font-semibold shadow-sm" : ""}`}>
              {t("جدول المقاسات", "Size chart")}
            </button>
          </div>
          <button type="button" onClick={p.onClose} className="text-2xl" aria-label={t("إغلاق", "Close")}>
            ×
          </button>
        </div>

        {tab === "assistant" && p.assistantEnabled ? (
          <div className="space-y-4">
            {editing ? (
              <>
                <div className={`grid gap-3 ${p.needsHeight && p.needsWeight ? "grid-cols-2" : "grid-cols-1"}`}>
                  {p.needsHeight && (
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">{t("طولك (سم)", "Height (cm)")}</span>
                      <input type="number" inputMode="numeric" value={p.profile.height ?? ""} onChange={(e) => p.onProfileChange({ ...p.profile, height: num(e.target.value) })} placeholder="175" className="input" />
                    </label>
                  )}
                  {p.needsWeight && (
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">{t("وزنك (كغ)", "Weight (kg)")}</span>
                      <input type="number" inputMode="numeric" value={p.profile.weight ?? ""} onChange={(e) => p.onProfileChange({ ...p.profile, weight: num(e.target.value) })} placeholder="70" className="input" />
                    </label>
                  )}
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">{t("كيف بتحب اللبسة؟", "How do you like it to fit?")}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(["tight", "regular", "loose"] as const).map((k) => (
                      <button key={k} type="button" aria-pressed={p.profile.fit === k} onClick={() => p.onProfileChange({ ...p.profile, fit: k })} className={`rounded-lg border py-2 text-sm ${p.profile.fit === k ? "border-primary bg-primary text-white" : ""}`}>
                        {fitLabel[k]}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <p className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-sm text-neutral-600">
                <span>
                  {[p.needsHeight && p.profile.height ? `${p.profile.height} ${t("سم", "cm")}` : "", p.needsWeight && p.profile.weight ? `${p.profile.weight} ${t("كغ", "kg")}` : "", fitLabel[p.profile.fit]].filter(Boolean).join(" · ")}
                </span>
                <button type="button" onClick={() => setEditing(true)} className="font-medium text-primary underline">
                  {t("غيّر", "Change")}
                </button>
              </p>
            )}

            {a && text && (
              <div aria-live="polite" className="rounded-xl bg-primary/5 p-4 text-center">
                {a.status === "ok" ? (
                  <>
                    <p className="text-sm text-neutral-600">{t("المقاس المناسب إلك", "Your recommended size")}</p>
                    <p className="my-1 text-4xl font-bold text-primary">{a.size}</p>
                  </>
                ) : (
                  <p className="font-semibold">{text.headline}</p>
                )}
                {text.lines.map((l) => (
                  <p key={l} className="mt-1 text-sm text-neutral-700">
                    {l}
                  </p>
                ))}
                {a.status === "ok" && (
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    {a.inStock ? (
                      <button type="button" onClick={() => p.onPick(a.size)} className="btn-primary">
                        {t(`اختار ${a.size}`, `Select ${a.size}`, `בחירת ${a.size}`)}
                      </button>
                    ) : null}
                    {a.alternative?.inStock && (
                      <button type="button" onClick={() => p.onPick(a.alternative!.size)} className="btn-secondary">
                        {t(`اختار ${a.alternative.size}`, `Select ${a.alternative.size}`, `בחירת ${a.alternative.size}`)}
                      </button>
                    )}
                  </div>
                )}
                {a.status === "out-of-range" && p.whatsappHref && (
                  <a href={p.whatsappHref} target="_blank" rel="noopener" className="btn-primary mt-3 inline-flex">
                    {t("اسألنا على واتساب", "Ask us on WhatsApp")}
                  </a>
                )}
              </div>
            )}

            <details className="rounded-xl border p-3">
              <summary className="cursor-pointer text-sm font-medium">{t("جدول المقاسات", "Size chart")}</summary>
              <div className="mt-3">
                <ChartTable {...p} />
              </div>
            </details>
          </div>
        ) : (
          <ChartTable {...p} />
        )}
      </div>
    </div>
  );
}

/** The garment measurements (+ body ranges, age) per size, and the chart note. Exported for store slots. */
export function ChartTable({ chart, locale, note }: Pick<SizeAssistantProps, "chart" | "locale" | "note">) {
  const t = tr(locale);
  const hasHeights = chartHasHeights(chart);
  const hasWeights = chartHasWeights(chart);
  const hasAges = chart.rows.some((r) => r.age);
  const range = (a?: number | null, b?: number | null) => (a == null && b == null ? "—" : `${a ?? ""}–${b ?? ""}`);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-center text-sm">
        <thead>
          <tr className="bg-neutral-50">
            <th className="p-2">{t("المقاس", "Size")}</th>
            {chart.columns.map((c) => (
              <th key={c.key} className="p-2">
                {byLocale(locale, c.labelAr, c.labelEn)}
              </th>
            ))}
            {hasAges && <th className="p-2">{t("العمر (سنة)", "Age (yrs)")}</th>}
            {hasHeights && <th className="p-2">{t("طول الشخص (سم)", "Height (cm)")}</th>}
            {hasWeights && <th className="p-2">{t("الوزن (كغ)", "Weight (kg)")}</th>}
          </tr>
        </thead>
        <tbody className="divide-y">
          {chart.rows.map((r) => (
            <tr key={r.size}>
              <td className="p-2 font-bold">{r.size}</td>
              {chart.columns.map((c) => (
                <td key={c.key} className="p-2">
                  {r.values[c.key] ?? "—"}
                </td>
              ))}
              {hasAges && (
                <td className="p-2 text-xs" dir="ltr">
                  {r.age ?? "—"}
                </td>
              )}
              {hasHeights && (
                <td className="p-2 text-xs" dir="ltr">
                  {range(r.heightMin, r.heightMax)}
                </td>
              )}
              {hasWeights && (
                <td className="p-2 text-xs" dir="ltr">
                  {range(r.weightMin, r.weightMax)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p className="mt-2 text-sm font-medium text-neutral-700">{note}</p>}
      <p className="mt-2 text-xs text-neutral-500">{t("القياسات بالسنتيمتر", "Measurements in cm")}</p>
      <p className="mt-1 text-xs text-neutral-500">{t("القياسات للقطعة وهي ممدودة، وممكن تختلف ±1–2 سم", "Garment measured flat; may vary by ±1–2 cm")}</p>
    </div>
  );
}
