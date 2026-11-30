"use client";

import { useState } from "react";
import { useT } from "@/lib/use-t";

/** Optional #rrggbb field: color picker + text, with "None" (categories, collections). */
export function AccentColor({ name, initial }: { name: string; initial: string }) {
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
