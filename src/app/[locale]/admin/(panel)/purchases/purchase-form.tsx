"use client";

import { useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { useT } from "@/lib/use-t";
import { Field } from "@/components/ui";
import { VariantPicker } from "@/components/admin/variant-picker";
import type { VariantHit } from "../variant-search";
import { createPurchase } from "./actions";

type Row = VariantHit & { quantity: number; unitCost: number };

export function PurchaseForm({ suppliers }: { suppliers: { id: number; name: string }[] }) {
  const t = useT();
  const locale = useLocale();
  const [rows, setRows] = useState<Row[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const total = rows.reduce((s, r) => s + r.quantity * r.unitCost, 0);
  const update = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 rounded-2xl border bg-white p-5 md:grid-cols-4">
        <Field label={t("المورد", "Supplier")}>
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="input">
            <option value="">—</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("رقم الفاتورة", "Invoice #")}>
          <input value={reference} onChange={(e) => setReference(e.target.value)} className="input" />
        </Field>
        <Field label={t("التاريخ", "Date")}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
        </Field>
        <Field label={t("ملاحظة", "Note")}>
          <input value={note} onChange={(e) => setNote(e.target.value)} className="input" />
        </Field>
      </div>

      <div className="space-y-3 rounded-2xl border bg-white p-5">
        <VariantPicker
          onPick={(v) =>
            setRows((rs) => (rs.some((r) => r.id === v.id) ? rs : [...rs, { ...v, quantity: 1, unitCost: Number(v.cost ?? 0) }]))
          }
        />
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <thead className="text-xs text-neutral-500">
                <tr>
                  <th className="p-2 text-start">{t("المنتج", "Product")}</th>
                  <th className="p-2 text-start">{t("الكمية", "Qty")}</th>
                  <th className="p-2 text-start">{t("تكلفة القطعة", "Unit cost")}</th>
                  <th className="p-2 text-start">{t("المجموع", "Total")}</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2">
                      <span className="font-medium">{locale === "ar" ? r.nameAr : r.nameEn}</span>
                      <span className="block text-xs text-neutral-500">
                        {locale === "ar" ? r.labelAr : r.labelEn} · {t("حالياً", "now")} {r.stock}
                      </span>
                    </td>
                    <td className="p-2">
                      <input type="number" min={1} value={r.quantity} onChange={(e) => update(r.id, { quantity: Math.max(1, Number(e.target.value) | 0) })} className="input w-24" />
                    </td>
                    <td className="p-2">
                      <input type="number" min={0} step="0.01" value={r.unitCost} onChange={(e) => update(r.id, { unitCost: Math.max(0, Number(e.target.value)) })} className="input w-28" />
                    </td>
                    <td className="p-2">{(r.quantity * r.unitCost).toFixed(2)}</td>
                    <td className="p-2">
                      <button type="button" className="text-red-600" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-end font-bold">
          {t("المجموع", "Total")}: {total.toFixed(2)} · {rows.reduce((s, r) => s + r.quantity, 0)} {t("قطعة", "units")}
        </p>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="button"
        className="btn-primary"
        disabled={!rows.length || pending}
        onClick={() =>
          start(async () => {
            setError("");
            const res = await createPurchase(
              {
                supplierId: supplierId ? Number(supplierId) : null,
                reference,
                purchasedAt: date,
                note,
                items: rows.map((r) => ({ variantId: r.id, quantity: r.quantity, unitCost: r.unitCost })),
              },
              locale,
            );
            if (res?.error) setError(res.error);
          })
        }
      >
        {pending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ وإضافة للمخزن", "Save & add to stock")}
      </button>
    </div>
  );
}
