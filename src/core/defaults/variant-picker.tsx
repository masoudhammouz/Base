"use client";

import type { VariantPickerProps } from "@/core/custom-types";
import { tr } from "@/lib/t";

/** Base variant picker (default of src/custom/VariantPicker.tsx): color swatches, then buttons per attribute. */
export function DefaultVariantPicker({ locale, attributes, onSelect }: VariantPickerProps) {
  const t = tr(locale);
  const color = attributes.find((a) => a.type === "color");
  return (
    <>
      {color && (
        <div>
          <p className="mb-2 text-sm">
            <span className="font-semibold">{color.name}:</span> {color.selectedLabel}
          </p>
          <div className="flex flex-wrap gap-2">
            {color.values.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                aria-label={c.label}
                aria-pressed={c.selected}
                onClick={() => onSelect(color.id, c.id)}
                className={`relative size-10 rounded-full border-2 p-0.5 transition ${c.selected ? "border-primary" : "border-transparent"} ${c.available ? "" : "opacity-40"}`}
              >
                <span className="block size-full rounded-full border border-neutral-300" style={{ background: c.colorHex ?? "#ccc" }} />
              </button>
            ))}
          </div>
        </div>
      )}

      {attributes
        .filter((a) => a.id !== color?.id)
        .map((a) => (
          <div key={a.id}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold">{a.name}</p>
              {a.sizeHelp ? (
                <div className="flex gap-3 text-sm">
                  {a.sizeHelp.assistant && (
                    <button type="button" onClick={a.sizeHelp.assistant} className="font-medium text-primary underline underline-offset-2">
                      {t("ساعدني أختار المقاس", "Find my size")}
                    </button>
                  )}
                  <button type="button" onClick={a.sizeHelp.guide} className="text-neutral-600 underline underline-offset-2">
                    {t("دليل المقاسات", "Size guide")}
                  </button>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {a.values.map((val) => (
                <button
                  key={val.id}
                  type="button"
                  aria-pressed={val.selected}
                  onClick={() => onSelect(a.id, val.id)}
                  className={`min-w-12 rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
                    val.selected ? "border-primary bg-primary text-white" : "border-neutral-300 bg-white hover:border-neutral-900"
                  } ${val.available ? "" : "text-neutral-400 line-through decoration-1"}`}
                >
                  {val.label}
                </button>
              ))}
            </div>
            {a.sizeHelp?.advice?.status === "ok" && a.sizeHelp.assistant && (
              <p data-size-advice="" className="mt-2 text-sm text-neutral-600">
                📏 {t(`مقاسك حسب قياساتك: ${a.sizeHelp.advice.size}`, `Your size from your measurements: ${a.sizeHelp.advice.size}`, `המידה שלכם לפי המידות שהזנתם: ${a.sizeHelp.advice.size}`)} ·{" "}
                <button type="button" onClick={a.sizeHelp.assistant} className="font-medium text-primary underline underline-offset-2">
                  {t("غيّر", "Change")}
                </button>
              </p>
            )}
          </div>
        ))}
    </>
  );
}
