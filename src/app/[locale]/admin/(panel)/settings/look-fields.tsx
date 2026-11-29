"use client";

import { useState } from "react";
import { useT } from "@/lib/use-t";
import { FONT_CSS, FONTS, HOME_SECTION_LABELS, RADII, RADIUS_VARS, type HomeSection, type Radius } from "@/lib/theme";

const RADIUS_LABELS: Record<Radius, [string, string]> = {
  sharp: ["حادّة", "Sharp"],
  rounded: ["مدوّرة", "Rounded"],
  pill: ["كبسولة", "Pill"],
};

/** Font, corner style, home sections order/toggles, size assistant (part of the settings form). */
export function LookFields({
  font,
  radius,
  sections: initialSections,
  sizeAssistant,
}: {
  font: string;
  radius: string;
  sections: HomeSection[];
  sizeAssistant: boolean;
}) {
  const t = useT();
  const [sections, setSections] = useState(initialSections);
  const [r, setR] = useState(radius);

  const move = (i: number, d: -1 | 1) =>
    setSections((list) => {
      const j = i + d;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  return (
    <>
      <label className="block space-y-1">
        <span className="text-sm font-medium">{t("الخط", "Font")}</span>
        <select name="fontFamily" defaultValue={font} className="input">
          {FONTS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: FONT_CSS[f] }}>
              {f}
            </option>
          ))}
        </select>
        <span className="block text-xs text-neutral-500">{t("بيتحمّل الخط المختار بس", "Only the chosen font is downloaded")}</span>
      </label>

      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{t("شكل الزوايا", "Corner style")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {RADII.map((k) => (
            <label
              key={k}
              className={`flex cursor-pointer flex-col items-center gap-2 border p-2 text-xs ${r === k ? "border-primary ring-2 ring-primary/20" : ""}`}
              style={{ borderRadius: RADIUS_VARS[k].card }}
            >
              <input type="radio" name="radius" value={k} checked={r === k} onChange={() => setR(k)} className="sr-only" />
              <span className="h-6 w-16 bg-primary" style={{ borderRadius: RADIUS_VARS[k].ui }} />
              {t(...RADIUS_LABELS[k])}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2 md:col-span-2">
        <legend className="text-sm font-medium">{t("أقسام الصفحة الرئيسية (الترتيب والإظهار)", "Home page sections (order & visibility)")}</legend>
        <input type="hidden" name="homeSections" value={JSON.stringify(sections)} />
        <ul className="divide-y rounded-lg border">
          {sections.map((s, i) => (
            <li key={s.key} className="flex items-center gap-2 px-3 py-2">
              <label className="flex flex-1 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={s.enabled}
                  onChange={(e) => setSections((list) => list.map((x) => (x.key === s.key ? { ...x, enabled: e.target.checked } : x)))}
                  className="h-4 w-4"
                />
                <span className={s.enabled ? "" : "text-neutral-400 line-through"}>{t(...HOME_SECTION_LABELS[s.key])}</span>
              </label>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t("لفوق", "Move up")} className="btn-secondary h-9 w-9 p-0">
                ↑
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === sections.length - 1} aria-label={t("لتحت", "Move down")} className="btn-secondary h-9 w-9 p-0">
                ↓
              </button>
            </li>
          ))}
        </ul>
      </fieldset>

      <label className="flex items-center gap-2 text-sm md:col-span-2">
        <input type="checkbox" name="showSizeAssistant" defaultChecked={sizeAssistant} className="h-4 w-4" />
        {t("إظهار مساعد المقاس بصفحة المنتج («ساعدني أختار المقاس»)", "Show the size assistant on product pages (“Find my size”)")}
      </label>
    </>
  );
}
