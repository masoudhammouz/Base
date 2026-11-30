"use client";

import { useT } from "@/lib/use-t";

/** Header checkbox: (un)check every row checkbox that belongs to the given form (form="…"). */
export function SelectAll({ form }: { form: string }) {
  const t = useT();
  return (
    <input
      type="checkbox"
      aria-label={t("تحديد الكل", "Select all")}
      className="size-5"
      onChange={(e) => {
        document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${form}"][name="productId"]`).forEach((cb) => (cb.checked = e.target.checked));
      }}
    />
  );
}
