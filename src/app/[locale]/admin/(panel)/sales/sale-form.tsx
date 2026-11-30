"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import { useT } from "@/lib/use-t";
import { formatPrice } from "@/lib/utils";
import { Field } from "@/components/ui";
import { FieldError, FormMessage, SubmitButton } from "@/components/form";
import { previewSale, saveSale } from "./actions";

type Cat = { id: number; nameAr: string; nameEn: string; parentId: number | null };
type Prod = { id: number; nameAr: string; nameEn: string; status: string; price: string };
type Col = { id: number; nameAr: string; nameEn: string; isActive: boolean };
type Scope = "all" | "filter";
type Sleeve = "" | "short" | "long";
export type SaleFormValues = {
  id: number;
  nameAr: string;
  nameEn: string;
  type: "percent" | "fixed";
  value: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  categoryIds: number[];
  collectionIds: number[];
  productIds: number[];
  sleeve: Sleeve;
  excludedProductIds: number[];
  badgeAr: string;
  badgeEn: string;
};

export function SaleForm({
  sale,
  categories,
  collections,
  products,
  hasSleeve,
  currency,
  defaultStart,
}: {
  sale: SaleFormValues | null;
  categories: Cat[];
  collections: Col[];
  products: Prod[];
  /** The store has the sleeve attribute (lib/sleeve.ts). */
  hasSleeve: boolean;
  currency: string;
  defaultStart: string;
}) {
  const t = useT();
  const locale = useLocale();
  const [state, action] = useActionState(saveSale, undefined);
  const [type, setType] = useState<"percent" | "fixed">(sale?.type ?? "percent");
  const [value, setValue] = useState(sale?.value ? String(Number(sale.value)) : "20");
  const [cats, setCats] = useState<number[]>(sale?.categoryIds ?? []);
  const [cols, setCols] = useState<number[]>(sale?.collectionIds ?? []);
  const [prods, setProds] = useState<number[]>(sale?.productIds ?? []);
  const [scope, setScope] = useState<Scope>(sale && (sale.categoryIds.length || sale.collectionIds.length || sale.productIds.length) ? "filter" : "all");
  const [sleeve, setSleeve] = useState<Sleeve>(sale?.sleeve ?? "");
  const [excluded, setExcluded] = useState<number[]>(sale?.excludedProductIds ?? []);
  const [preview, setPreview] = useState<{ count: number; total: number } | null>(null);
  const name = (x: { nameAr: string; nameEn: string }) => (locale === "ar" ? x.nameAr || x.nameEn : x.nameEn || x.nameAr);

  // Live preview: how many published products this sale will cover.
  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      try {
        const f = scope === "filter";
        const r = await previewSale({
          categoryIds: f ? cats : [],
          collectionIds: f ? cols : [],
          productIds: f ? prods : [],
          sleeve: sleeve || null,
          excludedProductIds: excluded,
        });
        if (live) setPreview(r);
      } catch {
        if (live) setPreview(null);
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [scope, cats, cols, prods, sleeve, excluded]);

  const example = useMemo(() => {
    const v = Number(value);
    if (!(v > 0)) return null;
    const price = 100;
    const after = Math.max(0, Math.round(price - (type === "percent" ? (price * v) / 100 : v) + 1e-9));
    return { price, after };
  }, [type, value]);

  const parents = categories.filter((c) => !c.parentId || !categories.some((p) => p.id === c.parentId));
  const childrenOf = (id: number) => categories.filter((c) => c.parentId === id);
  const toggle = (list: number[], set: (v: number[]) => void, id: number) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="id" value={sale?.id ?? ""} />
      <input type="hidden" name="locale" value={locale} />
      {cats.map((id) => (
        <input key={`c${id}`} type="hidden" name="categoryIds" value={id} />
      ))}
      {cols.map((id) => (
        <input key={`k${id}`} type="hidden" name="collectionIds" value={id} />
      ))}
      {prods.map((id) => (
        <input key={`p${id}`} type="hidden" name="productIds" value={id} />
      ))}
      {excluded.map((id) => (
        <input key={`x${id}`} type="hidden" name="excludedProductIds" value={id} />
      ))}

      <section className="grid gap-4 rounded-2xl border bg-white p-5 md:grid-cols-2">
        <Field label={t("الاسم (عربي)", "Name (Arabic)")}>
          <input name="nameAr" defaultValue={sale?.nameAr} dir="rtl" required className="input" placeholder="تخفيضات الشتاء" />
          <FieldError state={state} name="nameAr" />
        </Field>
        <Field label={t("الاسم (إنجليزي)", "Name (English)")}>
          <input name="nameEn" defaultValue={sale?.nameEn} dir="ltr" required className="input" placeholder="Winter sale" />
          <FieldError state={state} name="nameEn" />
        </Field>
        <Field label={t("نوع الخصم", "Discount type")}>
          <select name="type" value={type} onChange={(e) => setType(e.target.value as "percent" | "fixed")} className="input">
            <option value="percent">{t("نسبة %", "Percentage %")}</option>
            <option value="fixed">{t(`مبلغ ثابت (${currency})`, `Fixed amount (${currency})`)}</option>
          </select>
        </Field>
        <Field
          label={t("القيمة", "Value")}
          hint={example && t(`مثال: قطعة بـ ${formatPrice(example.price, currency, locale)} بتصير ${formatPrice(example.after, currency, locale)}`, `Example: ${formatPrice(example.price, currency, locale)} becomes ${formatPrice(example.after, currency, locale)}`)}
        >
          <input name="value" value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" required className="input" />
          <FieldError state={state} name="value" />
        </Field>
        <Field label={t("يبدأ", "Starts")} hint={t("بتوقيت المتجر", "Store time")}>
          <input type="datetime-local" name="startsAt" defaultValue={sale?.startsAt ?? defaultStart} className="input" />
          <FieldError state={state} name="startsAt" />
        </Field>
        <Field label={t("ينتهي (اختياري)", "Ends (optional)")} hint={t("فاضي = شغّال لحد ما توقفه", "Empty = runs until you switch it off")}>
          <input type="datetime-local" name="endsAt" defaultValue={sale?.endsAt ?? ""} className="input" />
          <FieldError state={state} name="endsAt" />
        </Field>
        <Field label={t("نص الشارة (عربي، اختياري)", "Badge text (Arabic, optional)")} hint={t("فاضي = «-20%» أو «-15₪»", "Empty = “-20%” or “-15₪”")}>
          <input name="badgeAr" defaultValue={sale?.badgeAr} dir="rtl" maxLength={40} className="input" placeholder="عرض الشتاء" />
        </Field>
        <Field label={t("نص الشارة (إنجليزي، اختياري)", "Badge text (English, optional)")}>
          <input name="badgeEn" defaultValue={sale?.badgeEn} dir="ltr" maxLength={40} className="input" placeholder="Winter deal" />
        </Field>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="isActive" defaultChecked={sale?.isActive ?? true} className="size-4" />
          {t("فعّال", "Active")}
        </label>
      </section>

      <section className="space-y-4 rounded-2xl border bg-white p-5">
        <h2 className="font-semibold">{t("على شو بينطبق؟", "What does it cover?")}</h2>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["all", t("كل المتجر", "Whole store")],
              ["filter", t("حسب التصنيف / المجموعة / المنتج", "By category / collection / product")],
            ] as [Scope, string][]
          ).map(([k, label]) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-white">
              <input type="radio" name="scope" value={k} checked={scope === k} onChange={() => setScope(k)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
        <FieldError state={state} name="scope" />

        {scope === "filter" && (
          <p className="rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">
            {t(
              "اختار فلتر أو أكثر. جوّا الفلتر الواحد أي اختيار بيكفي؛ إذا اخترت بأكثر من فلتر، المنتج لازم يطابق كلهم (مثلاً: «كأس العالم 2026» + «نسخة لاعب» = بس قمصان اللاعب تبع كأس العالم). الفلتر الفاضي ما بينحسب.",
              "Pick one or more filters. Inside one filter any choice counts; with several filters a product must match all of them (e.g. «World Cup 2026» + «Player version» = only World Cup player shirts). An empty filter is ignored.",
            )}
          </p>
        )}

        {scope === "filter" && (
          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-semibold">{t("التصنيفات", "Categories")}</legend>
            <p className="text-xs text-neutral-500">{t("التصنيفات الفرعية بتدخل تلقائياً.", "Sub-categories are included automatically.")}</p>
            {parents.map((p) => (
              <div key={p.id} className="space-y-1">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={cats.includes(p.id)} onChange={() => toggle(cats, setCats, p.id)} className="size-4" />
                  {name(p)}
                </label>
                {childrenOf(p.id).length > 0 && (
                  <div className="ms-6 flex flex-wrap gap-x-4 gap-y-1">
                    {childrenOf(p.id).map((c) => (
                      <label key={c.id} className={`flex items-center gap-2 text-sm ${cats.includes(p.id) ? "opacity-50" : ""}`}>
                        <input type="checkbox" checked={cats.includes(p.id) || cats.includes(c.id)} disabled={cats.includes(p.id)} onChange={() => toggle(cats, setCats, c.id)} className="size-4" />
                        {name(c)}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </fieldset>
        )}

        {scope === "filter" && collections.length > 0 && (
          <fieldset className="border-t pt-4">
            <legend className="sr-only">{t("المجموعات", "Collections")}</legend>
            <p aria-hidden className="mb-2 text-sm font-semibold">
              {t("المجموعات (المواسم…)", "Collections (seasons…)")}
            </p>
            <div className="flex flex-wrap gap-2">
              {collections.map((c) => (
                <label key={c.id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input type="checkbox" checked={cols.includes(c.id)} onChange={() => toggle(cols, setCols, c.id)} className="size-4" />
                  {name(c)}
                  {!c.isActive && <span className="text-xs text-neutral-400">({t("مخفية", "hidden")})</span>}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {scope === "filter" && (
          <div className="border-t pt-4">
            <p className="mb-2 text-sm font-semibold">{t("منتجات محددة", "Specific products")}</p>
            <ProductPicker products={products} selected={prods} onChange={setProds} />
          </div>
        )}

        {hasSleeve && (
          <fieldset className="border-t pt-4">
            <legend className="mb-2 text-sm font-semibold">{t("الكم", "Sleeve")}</legend>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["", t("الكل", "Both")],
                  ["short", t("نص كم بس", "Short sleeve only")],
                  ["long", t("كم طويل بس", "Long sleeve only")],
                ] as [Sleeve, string][]
              ).map(([k, label]) => (
                <label key={k || "both"} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-white">
                  <input type="radio" name="sleeve" value={k} checked={sleeve === k} onChange={() => setSleeve(k)} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
            {sleeve === "long" && (
              <p className="mt-2 text-xs text-neutral-500">
                {t("الخصم بيبين بصفحة المنتج لما يختار «كم طويل» وبالسلة؛ الكروت بتعرض سعر النص كم.", "The discount shows on the product page when «Long sleeve» is picked and in the cart; cards show the short-sleeve price.")}
              </p>
            )}
          </fieldset>
        )}

        <div className="border-t pt-4">
          <p className="mb-2 text-sm font-medium">{t("استثناء منتجات (اختياري)", "Excluded products (optional)")}</p>
          <ProductPicker products={products} selected={excluded} onChange={setExcluded} />
        </div>
      </section>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-2xl border bg-white/95 p-4 backdrop-blur">
        <p className="flex-1 text-sm" aria-live="polite">
          {preview === null ? (
            <span className="text-neutral-400">…</span>
          ) : (
            <>
              <b className={preview.count ? "text-primary" : "text-red-600"}>
                {t(`هذا التخفيض رح يشمل ${preview.count} منتج`, `This sale will cover ${preview.count} products`)}
              </b>
              <span className="text-neutral-500"> {t(`(من أصل ${preview.total} منشور)`, `(of ${preview.total} published)`)}</span>
            </>
          )}
        </p>
        <FormMessage state={state} />
        <SubmitButton />
      </div>
    </form>
  );
}

function ProductPicker({ products, selected, onChange }: { products: Prod[]; selected: number[]; onChange: (v: number[]) => void }) {
  const t = useT();
  const locale = useLocale();
  const [q, setQ] = useState("");
  const name = (p: Prod) => (locale === "ar" ? p.nameAr || p.nameEn : p.nameEn || p.nameAr);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const term = q.trim().toLowerCase();
  const matches = term ? products.filter((p) => p.nameAr.toLowerCase().includes(term) || p.nameEn.toLowerCase().includes(term)).slice(0, 30) : [];

  return (
    <div className="space-y-2">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((id) => (
            <span key={id} className="flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1 text-sm">
              {byId.get(id) ? name(byId.get(id)!) : `#${id}`}
              <button type="button" onClick={() => onChange(selected.filter((x) => x !== id))} className="text-neutral-500 hover:text-red-600" aria-label={t("إزالة", "Remove")}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("دوّر على منتج بالاسم…", "Search products by name…")} className="input" />
      {matches.length > 0 && (
        <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
          {matches.map((p) => {
            const on = selected.includes(p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onChange(on ? selected.filter((x) => x !== p.id) : [...selected, p.id])}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-neutral-50 ${on ? "bg-primary/5 font-medium" : ""}`}
                >
                  <span>
                    {on ? "✓ " : ""}
                    {name(p)}
                    {p.status !== "active" && <span className="ms-2 text-xs text-neutral-400">({t("مسودة", "draft")})</span>}
                  </span>
                  <span className="text-xs text-neutral-500">{p.price}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
