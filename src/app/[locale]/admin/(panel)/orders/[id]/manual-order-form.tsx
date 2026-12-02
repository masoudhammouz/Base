"use client";

import { useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { useT } from "@/lib/use-t";
import { phoneError } from "@/lib/utils";
import { Field } from "@/components/ui";
import { VariantPicker } from "@/components/admin/variant-picker";
import type { VariantHit } from "../../variant-search";
import { createManualOrder } from "../actions";
import { addressError, addressLabels, addressProblems, type AddressField } from "@/lib/address";

type Zone = { id: number; nameAr: string; nameEn: string; price: string };
type Original = {
  id: number;
  name: string;
  phone: string;
  altPhone: string;
  zoneId: number;
  city: string;
  area: string;
  address: string;
  note: string;
  items: { id: number; nameAr: string; nameEn: string; labelAr: string; labelEn: string; qty: number; unitPrice: string }[];
};

export function ManualOrderForm({ zones, original }: { zones: Zone[]; original: Original | null }) {
  const t = useT();
  const locale = useLocale();
  const [f, setF] = useState({
    name: original?.name ?? "",
    phone: original?.phone ?? "",
    altPhone: original?.altPhone ?? "",
    zoneId: original?.zoneId || zones[0]?.id || 0,
    city: original?.city ?? "",
    area: original?.area ?? "",
    address: original?.address ?? "",
    note: "",
    internalNote: original?.note ? `تبديل: ${original.note}` : "",
    source: (original ? "other" : "instagram") as "website" | "instagram" | "whatsapp" | "other",
    couponCode: "",
    extraDiscount: 0,
  });
  const [lines, setLines] = useState<(VariantHit & { qty: number })[]>([]);
  const [returns, setReturns] = useState<Record<number, number>>({});
  const [error, setError] = useState("");
  const [bad, setBad] = useState<string[]>([]);
  const L = addressLabels(t);
  const note = (k: AddressField) => (bad.includes(k) ? <span className="mt-1 block text-xs font-medium text-red-600">{addressError(k, t)}</span> : null);
  const inv = (k: string) => (bad.includes(k) ? "input border-red-500 ring-2 ring-red-100" : "input");
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setF((s) => ({ ...s, [k]: k === "zoneId" || k === "extraDiscount" ? Number(e.target.value) : e.target.value }));
    setBad((b) => b.filter((x) => x !== k));
  };

  const subtotal = lines.reduce((s, l) => s + Number(l.price) * l.qty, 0);
  const returnedValue = original ? original.items.reduce((s, i) => s + Number(i.unitPrice) * (returns[i.id] ?? 0), 0) : 0;
  const zone = zones.find((z) => z.id === f.zoneId);
  const discount = Math.min(subtotal, f.extraDiscount + returnedValue);
  const total = subtotal - discount + Number(zone?.price ?? 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <section className="grid gap-4 rounded-2xl border bg-white p-5 sm:grid-cols-2">
          <Field label={t("اسم الزبون", "Customer name")}>
            <input value={f.name} onChange={set("name")} className="input" required />
          </Field>
          <Field label={t("الهاتف", "Phone")}>
            <input value={f.phone} onChange={set("phone")} dir="ltr" className="input" required />
          </Field>
          <Field label={t("هاتف إضافي", "Alt phone")}>
            <input value={f.altPhone} onChange={set("altPhone")} dir="ltr" className="input" />
          </Field>
          <Field label={t("مصدر الطلب", "Source")}>
            <select value={f.source} onChange={set("source")} className="input">
              <option value="instagram">{t("إنستغرام", "Instagram")}</option>
              <option value="whatsapp">{t("واتساب", "WhatsApp")}</option>
              <option value="website">{t("الموقع", "Website")}</option>
              <option value="other">{t("أخرى", "Other")}</option>
            </select>
          </Field>
          <Field label={t("المنطقة", "Zone")}>
            <select value={f.zoneId} onChange={set("zoneId")} className="input">
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {locale === "ar" ? z.nameAr : z.nameEn} — {z.price}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${L.city} *`}>
            <input value={f.city} onChange={set("city")} className={inv("city")} required />
            {note("city")}
          </Field>
          <Field label={`${L.area} *`}>
            <input value={f.area} onChange={set("area")} className={inv("area")} required />
            {note("area")}
          </Field>
          <Field label={`${L.address} *`} className="sm:col-span-2">
            <input value={f.address} onChange={set("address")} placeholder={L.addressHint} className={inv("address")} required />
            {note("address")}
          </Field>
          <Field label={t("ملاحظة الزبون", "Customer note")}>
            <input value={f.note} onChange={set("note")} className="input" />
          </Field>
          <Field label={t("ملاحظة داخلية", "Internal note")}>
            <input value={f.internalNote} onChange={set("internalNote")} className="input" />
          </Field>
        </section>

        {original && (
          <section className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-5">
            <h2 className="font-semibold">{t("القطع اللي رجعها الزبون", "Items returned by the customer")}</h2>
            {original.items.map((i) => (
              <label key={i.id} className="flex items-center justify-between gap-3 text-sm">
                <span>
                  {locale === "ar" ? i.nameAr : i.nameEn} — {locale === "ar" ? i.labelAr : i.labelEn}
                </span>
                <input
                  type="number"
                  min={0}
                  max={i.qty}
                  value={returns[i.id] ?? 0}
                  onChange={(e) => setReturns((r) => ({ ...r, [i.id]: Math.max(0, Math.min(i.qty, Number(e.target.value) | 0)) }))}
                  className="input w-20"
                />
              </label>
            ))}
          </section>
        )}

        <section className="space-y-3 rounded-2xl border bg-white p-5">
          <h2 className="font-semibold">{original ? t("القطع الجديدة", "New items") : t("الأصناف", "Items")}</h2>
          <VariantPicker onPick={(v) => setLines((s) => (s.some((x) => x.id === v.id) ? s : [...s, { ...v, qty: 1 }]))} />
          <ul className="divide-y text-sm">
            {lines.map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-2">
                <span className="flex-1">
                  {locale === "ar" ? l.nameAr : l.nameEn}
                  <span className="block text-xs text-neutral-500">
                    {locale === "ar" ? l.labelAr : l.labelEn} · {l.price} · {t("متوفر", "stock")} {l.stock}
                  </span>
                </span>
                <input
                  type="number"
                  min={1}
                  max={l.stock}
                  value={l.qty}
                  onChange={(e) => setLines((s) => s.map((x) => (x.id === l.id ? { ...x, qty: Math.max(1, Math.min(x.stock, Number(e.target.value) | 0)) } : x)))}
                  className="input w-20"
                />
                <button type="button" className="text-red-600" onClick={() => setLines((s) => s.filter((x) => x.id !== l.id))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className="h-fit space-y-3 rounded-2xl border bg-white p-5 lg:sticky lg:top-20">
        <Field label={t("كوبون", "Coupon")}>
          <input value={f.couponCode} onChange={(e) => setF((s) => ({ ...s, couponCode: e.target.value.toUpperCase() }))} dir="ltr" className="input" />
        </Field>
        <Field label={t("خصم إضافي (مبلغ)", "Extra discount (amount)")}>
          <input type="number" min={0} value={f.extraDiscount} onChange={set("extraDiscount")} className="input" />
        </Field>
        <dl className="space-y-1 border-t pt-3 text-sm">
          <div className="flex justify-between">
            <dt>{t("المجموع", "Subtotal")}</dt>
            <dd>{subtotal.toFixed(2)}</dd>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-green-700">
              <dt>{original ? t("قيمة المرتجع + خصم", "Returned value + discount") : t("خصم", "Discount")}</dt>
              <dd>-{discount.toFixed(2)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>{t("التوصيل", "Delivery")}</dt>
            <dd>{zone?.price}</dd>
          </div>
          <div className="flex justify-between text-base font-bold">
            <dt>{t("الإجمالي", "Total")}</dt>
            <dd>{total.toFixed(2)}</dd>
          </div>
          <p className="text-xs text-neutral-500">{t("الكوبون بينحسب عند الحفظ", "Coupon is applied on save")}</p>
        </dl>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="button"
          className="btn-primary w-full"
          disabled={pending || !lines.length || !f.name || !f.phone}
          onClick={() => {
            const problems = addressProblems(f);
            setBad(problems);
            if (problems.length) {
              setError(t("العنوان ناقص — شوف الحقول الحمرا", "The address is incomplete — see the fields in red"));
              return;
            }
            start(async () => {
              setError("");
              const r = await createManualOrder({
                ...f,
                lines: lines.map((l) => ({ variantId: l.id, qty: l.qty })),
                exchangeOfOrderId: original?.id ?? null,
                returnItems: original ? Object.entries(returns).filter(([, q]) => q > 0).map(([id, q]) => ({ orderItemId: Number(id), qty: q })) : undefined,
                locale: locale === "en" ? "en" : "ar",
              });
              if (r?.error) {
                if ("fields" in r && r.fields) setBad(r.fields);
                const m: Record<string, [string, string]> = {
                  phone: ["رقم الهاتف غير صحيح", "Invalid phone"],
                  out_of_stock: ["في صنف مش متوفر بالكمية", "Not enough stock for an item"],
                  coupon: ["الكوبون غير صالح", "Invalid coupon"],
                  zone: ["اختار المنطقة", "Pick a zone"],
                };
                setError(r.error === "phone" ? phoneError(t) : t(...(m[r.error] ?? ["راجع البيانات", "Check the form"])));
              }
            });
          }}
        >
          {pending ? t("جارٍ الحفظ…", "Saving…") : t("إنشاء الطلب", "Create order")}
        </button>
      </aside>
    </div>
  );
}
