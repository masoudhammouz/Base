"use client";

import { useState } from "react";
import type { SizeChart } from "@/db/schema";
import { useT } from "@/lib/use-t";
import { ActionForm } from "@/components/form";
import { SizeChartEditor } from "@/components/admin/size-chart-editor";
import { saveProductSizeChart } from "./actions";

/**
 * Per-product size chart (overrides the category's). Empty = the product uses
 * its category's chart, else the parent category's.
 */
export function ProductSizeChart({ productId, chart, inherited, sizes }: { productId: number; chart: SizeChart | null; inherited: string | null; sizes: string[] }) {
  const t = useT();
  const [value, setValue] = useState<SizeChart>(chart ?? { columns: [], rows: [] });
  const own = value.rows.length > 0;
  return (
    <ActionForm action={saveProductSizeChart} className="space-y-3">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="sizeChart" value={JSON.stringify(value)} />
      <p className="text-sm text-neutral-600">
        {own
          ? t("هالمنتج إله جدول خاص (بيتقدّم على جدول التصنيف).", "This product has its own chart (it overrides the category's).")
          : inherited
            ? t(`هالمنتج بيستخدم جدول: ${inherited}. عبّي جدول هون بس إذا بدك جدول مختلف لهالمنتج.`, `This product uses the chart of: ${inherited}. Fill one here only if this product needs a different one.`)
            : t("ما في جدول لهالمنتج ولا لتصنيفه — مساعد المقاس مخفي.", "No chart for this product or its category — the size assistant is hidden.")}
      </p>
      <SizeChartEditor chart={value} onChange={setValue} sizes={sizes} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary">{t("حفظ الجدول", "Save chart")}</button>
        {own && (
          <button type="button" className="btn-secondary" onClick={() => setValue({ columns: [], rows: [] })}>
            {t("فضّي (رجّع لجدول التصنيف)", "Clear (use the category's)")}
          </button>
        )}
      </div>
    </ActionForm>
  );
}
