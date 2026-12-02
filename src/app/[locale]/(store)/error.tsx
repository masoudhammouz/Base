"use client";

import { useEffect } from "react";
import { Link } from "@/i18n/navigation";
import { useT } from "@/lib/use-t";

/**
 * Store 500: an error while rendering a store page. Same look as the Base 404
 * (src/core/defaults/small.tsx → DefaultNotFound), inside the store layout.
 * Errors in the layouts themselves are handled by src/app/global-error.tsx.
 */
export default function StoreError({ error }: { error: unknown }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-6xl font-bold text-primary">500</h1>
      <p className="text-neutral-600">{t("صار خطأ، جرّب كمان شوي", "Something went wrong, please try again shortly")}</p>
      <Link href="/" className="btn-primary">
        {t("رجوع للرئيسية", "Back to home")}
      </Link>
    </div>
  );
}
