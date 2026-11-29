"use client";

import { useState } from "react";
import { useT } from "@/lib/use-t";
import { FONT_CSS, FONTS, HOME_SECTION_LABELS, RADII, RADIUS_VARS, THEME_MODES, type HomeSection, type Radius, type ThemeMode } from "@/lib/theme";
import { customOptions } from "@/lib/custom-options";

const RADIUS_LABELS: Record<Radius, [string, string]> = {
  sharp: ["حادّة", "Sharp"],
  rounded: ["مدوّرة", "Rounded"],
  pill: ["كبسولة", "Pill"],
};

const THEME_LABELS: Record<ThemeMode, [string, string]> = {
  system: ["حسب جهاز الزبون", "Follow the visitor's device"],
  light: ["فاتح", "Light"],
  dark: ["داكن", "Dark"],
};

/** Font, corner style, light/dark, home sections order/toggles, store options, size assistant (part of the settings form). */
export function LookFields({
  font,
  radius,
  sections: initialSections,
  sizeAssistant,
  themeDefault,
  themeToggle,
  options: initialOptions,
}: {
  font: string;
  radius: string;
  sections: HomeSection[];
  sizeAssistant: boolean;
  themeDefault: string;
  themeToggle: boolean;
  options: Record<string, boolean>;
}) {
  const t = useT();
  const [sections, setSections] = useState(initialSections);
  const [options, setOptions] = useState(initialOptions);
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

      <label className="block space-y-1">
        <span className="text-sm font-medium">{t("ألوان المتجر (فاتح / داكن)", "Store colors (light / dark)")}</span>
        <select name="themeDefault" defaultValue={themeDefault} className="input">
          {THEME_MODES.map((m) => (
            <option key={m} value={m}>
              {t(...THEME_LABELS[m])}
            </option>
          ))}
        </select>
        <span className="block text-xs text-neutral-500">{t("الوضع الداكن بيحتاج ألوانه بملف theme.css للمتجر", "Dark mode needs its colors in the store's theme.css")}</span>
      </label>

      <label className="flex items-center gap-2 self-center text-sm">
        <input type="checkbox" name="themeToggle" defaultChecked={themeToggle} className="h-4 w-4" />
        {t("زر تبديل فاتح/داكن بالهيدر", "Light/dark switch in the header")}
      </label>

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

      {customOptions.length > 0 && (
        <fieldset className="space-y-2 md:col-span-2">
          <legend className="text-sm font-medium">{t("خيارات خاصة بالمتجر", "Store options")}</legend>
          <input type="hidden" name="customOptions" value={JSON.stringify(options)} />
          {customOptions.map((o) => (
            <label key={o.key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={options[o.key] ?? o.default}
                onChange={(e) => setOptions((v) => ({ ...v, [o.key]: e.target.checked }))}
                className="h-4 w-4"
              />
              {t(...o.label)}
            </label>
          ))}
        </fieldset>
      )}

      <label className="flex items-center gap-2 text-sm md:col-span-2">
        <input type="checkbox" name="showSizeAssistant" defaultChecked={sizeAssistant} className="h-4 w-4" />
        {t("إظهار مساعد المقاس بصفحة المنتج («ساعدني أختار المقاس»)", "Show the size assistant on product pages (“Find my size”)")}
      </label>
    </>
  );
}
