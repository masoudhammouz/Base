"use client";

import { useT } from "@/lib/use-t";

export function PrintButton({ label }: { label?: string }) {
  const t = useT();
  return (
    <button type="button" onClick={() => window.print()} className="btn-secondary print:hidden">
      {label ?? t("طباعة", "Print")}
    </button>
  );
}
