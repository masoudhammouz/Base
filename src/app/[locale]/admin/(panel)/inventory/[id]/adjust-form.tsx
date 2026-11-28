"use client";

import { useActionState } from "react";
import { useT } from "@/lib/use-t";
import { Field } from "@/components/ui";
import { FieldError, FormMessage, SubmitButton } from "@/components/form";
import { adjustStock } from "../actions";

export function AdjustForm({ variantId, current }: { variantId: number; current: number }) {
  const t = useT();
  const [state, action] = useActionState(adjustStock, undefined);
  return (
    <form action={action} className="space-y-3" key={current}>
      <input type="hidden" name="variantId" value={variantId} />
      <Field label={t("نوع التعديل", "Adjustment")}>
        <select name="mode" className="input" defaultValue="add">
          <option value="add">{t("زيادة", "Add")}</option>
          <option value="remove">{t("نقصان", "Remove")}</option>
          <option value="set">{t("تعيين الكمية (جرد)", "Set exact (count)")}</option>
        </select>
      </Field>
      <Field label={t("الكمية", "Quantity")}>
        <input name="quantity" type="number" min={0} required className="input" />
      </Field>
      <Field label={t("السبب", "Reason")}>
        <input name="reason" required placeholder={t("مثلاً: تالف، جرد، هدية…", "e.g. damaged, count, gift…")} className="input" />
        <FieldError state={state} name="reason" />
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton />
        <FormMessage state={state} />
      </div>
    </form>
  );
}
