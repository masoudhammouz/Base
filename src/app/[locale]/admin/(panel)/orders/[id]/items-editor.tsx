"use client";

import { useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { useT } from "@/lib/use-t";
import { VariantPicker } from "@/components/admin/variant-picker";
import { productImg } from "@/lib/images";
import { saveOrderItems } from "../actions";
import { SENT_TO_BOSTA } from "./messages";

type Item = { variantId: number; qty: number; nameAr: string; nameEn: string; labelAr: string; labelEn: string; unitPrice: string; stock: number; image?: string | null };

export function ItemsEditor({ orderId, items: initial }: { orderId: number; items: Item[] }) {
  const t = useT();
  const locale = useLocale();
  const [items, setItems] = useState(initial);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);
  const original = new Map(initial.map((i) => [i.variantId, i.qty]));
  const dirty = JSON.stringify(items.map((i) => [i.variantId, i.qty])) !== JSON.stringify(initial.map((i) => [i.variantId, i.qty]));

  return (
    <div className="space-y-3">
      <ul className="divide-y text-sm">
        {items.map((i) => {
          // Available = current stock + what this order already holds.
          const max = i.stock + (original.get(i.variantId) ?? 0);
          return (
            <li key={i.variantId} className="flex items-center justify-between gap-3 py-2">
              {i.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={productImg(i.image, 96)} alt="" loading="lazy" className="h-12 w-9 shrink-0 rounded bg-neutral-100 object-cover" />
              ) : (
                <span className="h-12 w-9 shrink-0 rounded bg-neutral-100" />
              )}
              <span className="flex-1">
                {locale === "ar" ? i.nameAr : i.nameEn}
                <span className="block text-xs text-neutral-500">
                  {locale === "ar" ? i.labelAr : i.labelEn} · {i.unitPrice}
                </span>
              </span>
              <input
                type="number"
                min={1}
                max={max}
                value={i.qty}
                onChange={(e) => setItems((s) => s.map((x) => (x.variantId === i.variantId ? { ...x, qty: Math.max(1, Math.min(max, Number(e.target.value) | 0)) } : x)))}
                className="input w-20"
              />
              <button type="button" className="text-red-600" onClick={() => setItems((s) => s.filter((x) => x.variantId !== i.variantId))} aria-label="remove">
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <VariantPicker
        onPick={(v) =>
          setItems((s) =>
            s.some((x) => x.variantId === v.id)
              ? s
              : [...s, { variantId: v.id, qty: 1, nameAr: v.nameAr, nameEn: v.nameEn, labelAr: v.labelAr, labelEn: v.labelEn, unitPrice: v.price, stock: v.stock, image: v.image }],
          )
        }
      />
      {error && (
        <p role="alert" className="text-sm text-red-600">
          ⚠ {error}
        </p>
      )}
      {saved && !dirty && !pending && (
        <p role="status" className="text-sm font-medium text-green-700">
          ✓ {t("انحفظت الأصناف وتعدّل المخزن", "Items saved, stock adjusted")}
        </p>
      )}
      {dirty && (
        <button
          type="button"
          className="btn-primary"
          disabled={pending || !items.length}
          onClick={() =>
            start(async () => {
              setError("");
              setSaved(false);
              let r: Awaited<ReturnType<typeof saveOrderItems>>;
              try {
                r = await saveOrderItems(orderId, items.map((i) => ({ variantId: i.variantId, qty: i.qty })), locale);
              } catch {
                setError(t("ما انحفظ — تأكد من النت وجرّب كمان مرة", "Not saved — check your connection and try again"));
                return;
              }
              if (!r?.error) setSaved(true);
              else
                setError(
                  r.error === "out_of_stock"
                    ? t("الكمية مش متوفرة بالمخزن", "Not enough stock")
                    : r.error === "bosta"
                      ? t(SENT_TO_BOSTA[0], SENT_TO_BOSTA[1])
                      : t("ما زبط الحفظ", "Save failed"),
                );
            })
          }
        >
          {pending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ تعديل الأصناف (المخزن بيتعدّل)", "Save items (stock adjusts)")}
        </button>
      )}
    </div>
  );
}
