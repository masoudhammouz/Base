"use client";

import { useActionState, useMemo, useState, type ReactNode } from "react";
import { useLocale } from "next-intl";
import { useT } from "@/lib/use-t";
import type { Announcement, CountdownContent, HeroContent } from "@/lib/home-content";
import type { SaleCampaignSettings } from "@/lib/sale-campaign";
import { MAX_ANNOUNCEMENTS, MAX_FEATURED_CATEGORIES, MAX_FEATURED_PRODUCTS } from "@/lib/home-content";
import { Field } from "@/components/ui";
import { FieldError, FormMessage, SubmitButton } from "@/components/form";
import { ImageInput } from "@/components/admin/image-input";
import { saveHomeContent } from "./actions";

type ProductOpt = { id: number; nameAr: string; nameEn: string; status: string };
type CategoryOpt = { id: number; nameAr: string; nameEn: string; parentId: number | null; isActive: boolean };

export function HomeForm({
  initial,
  sale,
  products,
  categories,
  canUpload,
}: {
  initial: {
    announcements: Announcement[];
    announcementEnabled: boolean;
    hero: Partial<HeroContent>;
    featuredProductIds: number[];
    featuredCategoryIds: number[];
    countdown: Partial<CountdownContent>;
  };
  sale: SaleCampaignSettings;
  products: ProductOpt[];
  categories: CategoryOpt[];
  canUpload: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const [state, action] = useActionState(saveHomeContent, undefined);
  const [messages, setMessages] = useState<Announcement[]>(initial.announcements.length ? initial.announcements : [{ ar: "", en: "" }]);
  const [productIds, setProductIds] = useState(initial.featuredProductIds);
  const [categoryIds, setCategoryIds] = useState(initial.featuredCategoryIds);
  const h = initial.hero;
  const c = initial.countdown;
  const name = (x: { nameAr: string; nameEn: string }) => (locale === "ar" ? x.nameAr : x.nameEn);

  const catLabel = (x: CategoryOpt) => {
    const parent = x.parentId ? categories.find((p) => p.id === x.parentId) : null;
    return parent ? `${name(parent)} › ${name(x)}` : name(x);
  };

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="announcements" value={JSON.stringify(messages)} />
      <input type="hidden" name="featuredProductIds" value={JSON.stringify(productIds)} />
      <input type="hidden" name="featuredCategoryIds" value={JSON.stringify(categoryIds)} />

      {/* ───── Announcement bar ───── */}
      <Card title={t("شريط الإعلانات", "Announcement bar")} hint={t("أكثر من رسالة؟ بيتبدّلوا كل كم ثانية.", "More than one message? They rotate every few seconds.")}>
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input type="checkbox" name="announcementEnabled" defaultChecked={initial.announcementEnabled} className="size-4" />
          {t("إظهار الشريط", "Show the bar")}
        </label>
        <div className="space-y-2 md:col-span-2">
          {messages.map((m, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border p-2 sm:flex-nowrap">
              <input
                value={m.ar}
                onChange={(e) => setMessages((l) => l.map((x, j) => (j === i ? { ...x, ar: e.target.value } : x)))}
                dir="rtl"
                maxLength={200}
                placeholder={t("الرسالة (عربي)", "Message (Arabic)")}
                className="input"
              />
              <input
                value={m.en}
                onChange={(e) => setMessages((l) => l.map((x, j) => (j === i ? { ...x, en: e.target.value } : x)))}
                dir="ltr"
                maxLength={200}
                placeholder={t("الرسالة (إنجليزي)", "Message (English)")}
                className="input"
              />
              <OrderButtons i={i} n={messages.length} onMove={(d) => setMessages((l) => move(l, i, d))} onRemove={() => setMessages((l) => l.filter((_, j) => j !== i))} />
            </div>
          ))}
          {messages.length < MAX_ANNOUNCEMENTS && (
            <button type="button" className="btn-secondary" onClick={() => setMessages((l) => [...l, { ar: "", en: "" }])}>
              {t("+ رسالة", "+ Message")}
            </button>
          )}
          <FieldError state={state} name="announcements" />
        </div>
      </Card>

      {/* ───── Hero ───── */}
      <Card title={t("الواجهة (Hero)", "Hero")} hint={t("بتطلع أول الصفحة. اتركها فاضية لتطلع البنرات أو اسم المتجر.", "Shown at the top. Leave empty to show banners or the store name.")}>
        <Field label={t("العنوان (عربي)", "Title (Arabic)")}>
          <input name="heroTitleAr" defaultValue={h.titleAr ?? ""} dir="rtl" maxLength={160} className="input" />
        </Field>
        <Field label={t("العنوان (إنجليزي)", "Title (English)")}>
          <input name="heroTitleEn" defaultValue={h.titleEn ?? ""} dir="ltr" maxLength={160} className="input" />
        </Field>
        <Field label={t("النص الفرعي (عربي)", "Subtitle (Arabic)")}>
          <input name="heroSubtitleAr" defaultValue={h.subtitleAr ?? ""} dir="rtl" maxLength={300} className="input" />
        </Field>
        <Field label={t("النص الفرعي (إنجليزي)", "Subtitle (English)")}>
          <input name="heroSubtitleEn" defaultValue={h.subtitleEn ?? ""} dir="ltr" maxLength={300} className="input" />
        </Field>
        <Field label={t("الصورة", "Image")} className="md:col-span-2">
          <ImageInput name="heroImage" defaultValue={h.image} folder="home" canUpload={canUpload} />
          <FieldError state={state} name="heroImage" />
        </Field>
        <ButtonFields prefix="heroPrimary" label={t("الزر الأساسي", "Primary button")} h={h} k="primary" state={state} />
        <ButtonFields prefix="heroSecondary" label={t("الزر الثانوي", "Secondary button")} h={h} k="secondary" state={state} />
      </Card>

      {/* ───── Featured products ───── */}
      <Card
        title={t("منتجات مختارة", "Featured products")}
        hint={t(
          `لحد ${MAX_FEATURED_PRODUCTS} منتج بالترتيب اللي بتختاره. المنتجات غير المنشورة ما بتطلع بالمتجر. إذا القائمة فاضية بتطلع المنتجات المعلّمة «مميز».`,
          `Up to ${MAX_FEATURED_PRODUCTS} products in your order. Unpublished products don't show in the store. Empty list = products marked “featured”.`,
        )}
      >
        <OrderedPicker
          ids={productIds}
          setIds={setProductIds}
          max={MAX_FEATURED_PRODUCTS}
          options={products.map((p) => ({ id: p.id, label: name(p), warn: p.status !== "active" ? t("غير منشور", "Not published") : null }))}
          searchPlaceholder={t("دوّر على منتج…", "Search products…")}
        />
        <FieldError state={state} name="featuredProductIds" />
      </Card>

      {/* ───── Featured categories ───── */}
      <Card title={t("تصنيفات مختارة", "Featured categories")} hint={t("إذا القائمة فاضية بتطلع كل التصنيفات الرئيسية.", "Empty list = all top-level categories.")}>
        <OrderedPicker
          ids={categoryIds}
          setIds={setCategoryIds}
          max={MAX_FEATURED_CATEGORIES}
          options={categories.map((x) => ({ id: x.id, label: catLabel(x), warn: x.isActive ? null : t("مخفي", "Hidden") }))}
          searchPlaceholder={t("دوّر على تصنيف…", "Search categories…")}
        />
        <FieldError state={state} name="featuredCategoryIds" />
      </Card>

      {/* ───── Countdown ───── */}
      <Card
        title={t("عدّ تنازلي لحدث (اختياري)", "Event countdown (optional)")}
        hint={t("بيختفي لحاله لما يخلص الوقت. اترك التاريخ فاضي لإخفائه.", "Hides itself once the time has passed. Leave the date empty to hide it.")}
      >
        <Field label={t("العنوان (عربي)", "Title (Arabic)")}>
          <input name="countdownTitleAr" defaultValue={c.titleAr ?? ""} dir="rtl" maxLength={160} className="input" />
        </Field>
        <Field label={t("العنوان (إنجليزي)", "Title (English)")}>
          <input name="countdownTitleEn" defaultValue={c.titleEn ?? ""} dir="ltr" maxLength={160} className="input" />
        </Field>
        <Field label={t("ينتهي بـ (توقيت فلسطين)", "Ends at (Palestine time)")}>
          <input type="datetime-local" name="countdownEndsAt" defaultValue={c.endsAt ?? ""} dir="ltr" className="input" />
          <FieldError state={state} name="countdownEndsAt" />
        </Field>
        <Field label={t("الرابط", "Link")} hint={t("مثلاً /c/new أو https://…", "e.g. /c/new or https://…")}>
          <input name="countdownLink" defaultValue={c.link ?? ""} dir="ltr" className="input" />
          <FieldError state={state} name="countdownLink" />
        </Field>
        <Field label={t("الصورة", "Image")} className="md:col-span-2">
          <ImageInput name="countdownImage" defaultValue={c.image} folder="home" canUpload={canUpload} />
          <FieldError state={state} name="countdownImage" />
        </Field>
      </Card>

      {/* ───── Sale campaign ───── */}
      <Card
        title={t("العروض على بطاقات الأقسام", "Sale on category cards")}
        hint={t(
          "لما يكون في منتجات عليها عرض، بطاقات الأقسام (النسخ) بالرئيسية بتطلع شارة الخصم وأقل سعر، وفوقها شريط بيودّي لصفحة العروض. بيختفي لحاله لما ما يكون في عروض.",
          "When products are on sale, the home category (version) cards show the discount badge and the lowest price, with a banner above them linking to the sale page. Hidden by itself when nothing is on sale.",
        )}
      >
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <input type="checkbox" name="saleEnabled" defaultChecked={sale.enabled} className="size-4" />
          {t("إظهار العروض على بطاقات النسخ", "Show sale on version cards")}
        </label>
        <Field label={t("اسم الحملة (عربي)", "Campaign name (Arabic)")} hint={t("فاضي = «عروض»", "Empty = “عروض”")}>
          <input name="saleNameAr" defaultValue={sale.nameAr ?? ""} dir="rtl" maxLength={60} className="input" />
        </Field>
        <Field label={t("اسم الحملة (إنجليزي)", "Campaign name (English)")} hint={t("فاضي = «Sale»", "Empty = “Sale”")}>
          <input name="saleNameEn" defaultValue={sale.nameEn ?? ""} dir="ltr" maxLength={60} className="input" />
        </Field>
        <Field label={t("اسم الحملة (عبري)", "Campaign name (Hebrew)")} hint={t("فاضي = «מבצע»", "Empty = “מבצע”")}>
          <input name="saleNameHe" defaultValue={sale.nameHe ?? ""} dir="rtl" maxLength={60} className="input" />
        </Field>
        <div className="hidden md:block" />
        <Field label={t("نص قصير (عربي، اختياري)", "Subtitle (Arabic, optional)")}>
          <input name="saleSubtitleAr" defaultValue={sale.subtitleAr ?? ""} dir="rtl" maxLength={120} className="input" />
        </Field>
        <Field label={t("نص قصير (إنجليزي، اختياري)", "Subtitle (English, optional)")}>
          <input name="saleSubtitleEn" defaultValue={sale.subtitleEn ?? ""} dir="ltr" maxLength={120} className="input" />
        </Field>
        <Field label={t("نص قصير (عبري، اختياري)", "Subtitle (Hebrew, optional)")}>
          <input name="saleSubtitleHe" defaultValue={sale.subtitleHe ?? ""} dir="rtl" maxLength={120} className="input" />
        </Field>
      </Card>

      <div className="sticky bottom-0 flex items-center gap-3 border-t bg-neutral-50/90 py-4 backdrop-blur">
        <SubmitButton />
        <FormMessage state={state} />
      </div>
    </form>
  );
}

function move<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border bg-white p-5">
      <h2 className="font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-sm text-neutral-500">{hint}</p>}
      <div className="mt-4 grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

function ButtonFields({
  prefix,
  label,
  h,
  k,
  state,
}: {
  prefix: "heroPrimary" | "heroSecondary";
  label: string;
  h: Partial<HeroContent>;
  k: "primary" | "secondary";
  state: Parameters<typeof FieldError>[0]["state"];
}) {
  const t = useT();
  return (
    <fieldset className="space-y-2 rounded-lg border p-3 md:col-span-2">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        <input name={`${prefix}TextAr`} defaultValue={h[`${k}TextAr`] ?? ""} dir="rtl" maxLength={60} placeholder={t("النص (عربي)", "Text (Arabic)")} className="input" />
        <input name={`${prefix}TextEn`} defaultValue={h[`${k}TextEn`] ?? ""} dir="ltr" maxLength={60} placeholder={t("النص (إنجليزي)", "Text (English)")} className="input" />
        <input name={`${prefix}Link`} defaultValue={h[`${k}Link`] ?? ""} dir="ltr" placeholder="/shop" className="input" />
      </div>
      <FieldError state={state} name={`${prefix}Link`} />
      <p className="text-xs text-neutral-500">{t("الزر بيطلع بس إذا فيه نص ورابط.", "The button shows only with both a text and a link.")}</p>
    </fieldset>
  );
}

function OrderButtons({ i, n, onMove, onRemove }: { i: number; n: number; onMove: (d: -1 | 1) => void; onRemove: () => void }) {
  const t = useT();
  return (
    <div className="flex shrink-0 gap-1">
      <button type="button" onClick={() => onMove(-1)} disabled={i === 0} aria-label={t("لفوق", "Move up")} className="btn-secondary h-9 w-9 p-0">
        ↑
      </button>
      <button type="button" onClick={() => onMove(1)} disabled={i === n - 1} aria-label={t("لتحت", "Move down")} className="btn-secondary h-9 w-9 p-0">
        ↓
      </button>
      <button type="button" onClick={onRemove} aria-label={t("حذف", "Remove")} className="btn-secondary h-9 w-9 p-0 text-red-600">
        ×
      </button>
    </div>
  );
}

/** Ordered list of ids with a search box to add more. */
function OrderedPicker({
  ids,
  setIds,
  max,
  options,
  searchPlaceholder,
}: {
  ids: number[];
  setIds: (f: (l: number[]) => number[]) => void;
  max: number;
  options: { id: number; label: string; warn: string | null }[];
  searchPlaceholder: string;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return options.filter((o) => !ids.includes(o.id) && (!s || o.label.toLowerCase().includes(s) || String(o.id) === s)).slice(0, 8);
  }, [q, options, ids]);
  const full = ids.length >= max;

  return (
    <div className="space-y-3 md:col-span-2">
      {ids.length > 0 ? (
        <ol className="divide-y rounded-lg border">
          {ids.map((id, i) => {
            const o = byId.get(id);
            return (
              <li key={id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="w-6 text-neutral-400">{i + 1}.</span>
                <span className="flex-1">
                  {o?.label ?? `#${id}`}
                  {(o?.warn || !o) && <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{o?.warn ?? t("محذوف", "Deleted")}</span>}
                </span>
                <OrderButtons i={i} n={ids.length} onMove={(d) => setIds((l) => move(l, i, d))} onRemove={() => setIds((l) => l.filter((x) => x !== id))} />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-neutral-500">{t("ما في اختيارات — رح يطلع الافتراضي.", "Nothing picked — the default is shown.")}</p>
      )}
      {full ? (
        <p className="text-xs text-neutral-500">{t(`الحد الأقصى ${max}`, `Maximum ${max}`)}</p>
      ) : (
        <div className="space-y-1">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} className="input" />
          {matches.length > 0 && (
            <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border">
              {matches.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => setIds((l) => (l.includes(o.id) || l.length >= max ? l : [...l, o.id]))}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-neutral-50"
                  >
                    <span>
                      {o.label}
                      {o.warn && <span className="ms-2 text-xs text-amber-700">({o.warn})</span>}
                    </span>
                    <span className="text-primary">{t("+ إضافة", "+ Add")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
