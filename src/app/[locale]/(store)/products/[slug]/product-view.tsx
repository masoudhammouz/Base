"use client";

import { useMemo, useState, useTransition } from "react";
import { useLocale } from "next-intl";
import type { ProductDetail, Zone } from "@/lib/catalog";
import { useT } from "@/lib/use-t";
import { img, srcSet } from "@/lib/images";
import { formatPrice, waLink } from "@/lib/utils";
import { saleBadge } from "@/lib/sale-badge";
import { chartHasHeights, chartHasWeights, recommendSize, type Fit } from "@/lib/size-assistant";
import { useCart } from "@/components/store/cart";
import { requestBackInStock } from "../../actions";

type Settings = { currency: string; lowStock: number; whatsapp: string | null; exchangeDays: number; site: string; sizeAssistant: boolean };

export function ProductView({ product, settings, zones }: { product: ProductDetail; settings: Settings; zones: Zone[] }) {
  const t = useT();
  const locale = useLocale();
  const cart = useCart();
  const L = (o: { valueAr: string; valueEn: string }) => (locale === "ar" ? o.valueAr : o.valueEn);
  const name = locale === "ar" ? product.nameAr : product.nameEn;
  const description = locale === "ar" ? product.descriptionAr : product.descriptionEn;
  const modelInfo = locale === "ar" ? product.modelInfoAr : product.modelInfoEn;

  const colorAttr = product.attributes.find((a) => a.type === "color");
  const sizeAttr = product.attributes.find((a) => a.code === "size") ?? product.attributes.find((a) => a.type !== "color");

  // Initial selection: single-value attributes, and the first color in stock.
  const [selected, setSelected] = useState<Record<number, number>>(() => {
    const init: Record<number, number> = {};
    for (const a of product.attributes) if (a.values.length === 1) init[a.id] = a.values[0].id;
    if (colorAttr && !init[colorAttr.id]) {
      const inStock = colorAttr.values.find((c) => product.variants.some((v) => v.stock > 0 && v.valueIds.includes(c.id)));
      if (inStock) init[colorAttr.id] = inStock.id;
    }
    return init;
  });
  const [qty, setQty] = useState(1);
  const [imageIdx, setImageIdx] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [guideOpen, setGuideOpen] = useState<false | "guide" | "assistant">(false);
  const [hint, setHint] = useState("");

  const allSelected = product.attributes.every((a) => selected[a.id]);
  const variant = useMemo(
    () => (allSelected ? product.variants.find((v) => product.attributes.every((a) => v.valueIds.includes(selected[a.id]))) : undefined),
    [allSelected, product, selected],
  );

  /** Is this value purchasable given the other current selections? */
  const available = (attrId: number, valueId: number) =>
    product.variants.some(
      (v) =>
        v.stock > 0 &&
        v.valueIds.includes(valueId) &&
        product.attributes.every((a) => a.id === attrId || !selected[a.id] || v.valueIds.includes(selected[a.id])),
    );

  const images = useMemo(() => {
    const color = colorAttr ? selected[colorAttr.id] : undefined;
    const forColor = color ? product.images.filter((i) => i.attributeValueId === color || i.attributeValueId === null) : product.images;
    return forColor.length ? forColor : product.images;
  }, [colorAttr, product.images, selected]);
  const mainImage = images[Math.min(imageIdx, images.length - 1)];

  // Real sale (per variant) wins; otherwise the manual "was" price, display only.
  const regular = variant?.price ?? product.price;
  const autoSale = variant ? variant.sale : product.sale;
  const price = (variant ? variant.salePrice : product.salePrice) ?? regular;
  const was = autoSale ? regular : product.compareAtPrice && Number(product.compareAtPrice) > Number(regular) ? product.compareAtPrice : null;
  const sale = !!was;
  const badge = autoSale ? saleBadge(autoSale, locale, settings.currency) : was ? `-${Math.round((1 - Number(price) / Number(was)) * 100)}%` : "";
  const totalStock = product.variants.reduce((s, v) => s + v.stock, 0);
  const soldOut = totalStock === 0 || (variant && variant.stock === 0);

  const labelFor = (v: { valueIds: number[] }, loc: "ar" | "en") =>
    product.attributes
      .map((a) => a.values.find((x) => v.valueIds.includes(x.id)))
      .filter(Boolean)
      .map((x) => (loc === "ar" ? x!.valueAr : x!.valueEn))
      .join(" / ");

  const addToCart = () => {
    if (!variant) {
      const missing = product.attributes.find((a) => !selected[a.id]);
      setHint(missing ? t(`اختار ${missing.nameAr}`, `Select ${missing.nameEn.toLowerCase()}`) : "");
      return;
    }
    if (variant.stock === 0) return;
    cart.add(
      {
        variantId: variant.id,
        slug: product.slug,
        nameAr: product.nameAr,
        nameEn: product.nameEn,
        labelAr: labelFor(variant, "ar"),
        labelEn: labelFor(variant, "en"),
        price: variant.salePrice ?? variant.price,
        regularPrice: variant.price,
        image: mainImage?.url ?? product.images[0]?.url ?? null,
        max: variant.stock,
      },
      qty,
    );
    setHint("");
    try {
      // Meta Pixel AddToCart (if installed)
      (window as unknown as { fbq?: (...a: unknown[]) => void }).fbq?.("track", "AddToCart", { value: Number(variant.salePrice ?? variant.price) * qty, currency: settings.currency });
    } catch {}
  };

  const shareUrl = `${settings.site}/${locale}/products/${product.slug}`;

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-12">
      {/* ───── Gallery ───── */}
      <div className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        <div className="relative">
          <div className="flex snap-x snap-mandatory overflow-x-auto rounded-card bg-neutral-100 [scrollbar-width:none] lg:hidden">
            {images.map((im, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={im.id}
                src={img(im.url, 900)}
                srcSet={srcSet(im.url, [480, 640, 828, 1080])}
                sizes="100vw"
                alt={name}
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : undefined}
                className="aspect-[3/4] w-full shrink-0 snap-center object-cover"
                onClick={() => {
                  setImageIdx(i);
                  setLightbox(true);
                }}
              />
            ))}
            {images.length === 0 && <div className="aspect-[3/4] w-full" />}
          </div>
          {mainImage && (
            <button type="button" onClick={() => setLightbox(true)} className="hidden w-full overflow-hidden rounded-card bg-neutral-100 lg:block" aria-label={t("تكبير", "Zoom")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img(mainImage.url, 1200)} srcSet={srcSet(mainImage.url, [640, 900, 1200, 1600])} sizes="50vw" alt={name} fetchPriority="high" className="aspect-[3/4] w-full cursor-zoom-in object-cover" />
            </button>
          )}
          {images.length > 1 && <span className="absolute bottom-3 start-3 rounded-full bg-white/90 px-2 py-0.5 text-xs lg:hidden">{images.length} 📷</span>}
        </div>
        {images.length > 1 && (
          <div className="hidden gap-2 overflow-x-auto lg:flex">
            {images.map((im, i) => (
              <button key={im.id} type="button" onClick={() => setImageIdx(i)} className={`shrink-0 overflow-hidden rounded-lg border-2 ${i === imageIdx ? "border-primary" : "border-transparent"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img(im.url, 160)} alt="" loading="lazy" className="h-24 w-18 object-cover" />
              </button>
            ))}
          </div>
        )}
        {product.videoUrl && <video src={product.videoUrl} controls playsInline preload="none" className="w-full rounded-2xl" />}
      </div>

      {/* ───── Info ───── */}
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold sm:text-3xl">{name}</h1>
          <p className="flex items-baseline gap-3">
            <span className={`text-2xl font-bold ${sale ? "text-accent" : ""}`}>{formatPrice(price, settings.currency, locale)}</span>
            {sale && (
              <>
                <span className="text-neutral-400 line-through">{formatPrice(was!, settings.currency, locale)}</span>
                <span className="rounded-full bg-accent/10 px-2 py-0.5 text-sm font-bold text-accent">{badge}</span>
              </>
            )}
          </p>
          {autoSale && <p className="text-sm font-medium text-accent">🏷️ {locale === "ar" ? autoSale.nameAr : autoSale.nameEn}</p>}
        </div>

        {colorAttr && (
          <div>
            <p className="mb-2 text-sm">
              <span className="font-semibold">{locale === "ar" ? colorAttr.nameAr : colorAttr.nameEn}:</span>{" "}
              {selected[colorAttr.id] ? L(colorAttr.values.find((v) => v.id === selected[colorAttr.id])!) : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {colorAttr.values.map((c) => {
                const on = selected[colorAttr.id] === c.id;
                const ok = product.variants.some((v) => v.stock > 0 && v.valueIds.includes(c.id));
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={L(c)}
                    aria-label={L(c)}
                    aria-pressed={on}
                    onClick={() => {
                      setSelected((s) => ({ ...s, [colorAttr.id]: c.id }));
                      setImageIdx(0);
                    }}
                    className={`relative size-10 rounded-full border-2 p-0.5 transition ${on ? "border-primary" : "border-transparent"} ${ok ? "" : "opacity-40"}`}
                  >
                    <span className="block size-full rounded-full border border-neutral-300" style={{ background: c.colorHex ?? "#ccc" }} />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {product.attributes
          .filter((a) => a.id !== colorAttr?.id)
          .map((a) => (
            <div key={a.id}>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold">{locale === "ar" ? a.nameAr : a.nameEn}</p>
                {a.id === sizeAttr?.id && product.sizeChart?.rows?.length ? (
                  <div className="flex gap-3 text-sm">
                    {settings.sizeAssistant && (
                      <button type="button" onClick={() => setGuideOpen("assistant")} className="font-medium text-primary underline underline-offset-2">
                      {t("ساعدني أختار المقاس", "Find my size")}
                    </button>
                    )}
                    <button type="button" onClick={() => setGuideOpen("guide")} className="text-neutral-600 underline underline-offset-2">
                      {t("دليل المقاسات", "Size guide")}
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {a.values.map((val) => {
                  const on = selected[a.id] === val.id;
                  const ok = available(a.id, val.id);
                  return (
                    <button
                      key={val.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setSelected((s) => ({ ...s, [a.id]: val.id }));
                        setHint("");
                      }}
                      className={`min-w-12 rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
                        on ? "border-primary bg-primary text-white" : "border-neutral-300 bg-white hover:border-neutral-900"
                      } ${ok ? "" : "text-neutral-400 line-through decoration-1"}`}
                    >
                      {L(val)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

        {modelInfo && <p className="text-sm text-neutral-600">📏 {modelInfo}</p>}

        {variant && variant.stock > 0 && variant.stock <= settings.lowStock && (
          <p className="text-sm font-medium text-amber-600">
            🔥 {t(`باقي ${variant.stock} ${variant.stock === 1 ? "قطعة" : "قطع"} بس`, `Only ${variant.stock} left`)}
          </p>
        )}

        {soldOut ? (
          <NotifyMe variantId={variant?.id ?? null} />
        ) : (
          <div className="space-y-2">
            <div className="flex gap-3">
              <div className="flex items-center rounded-lg border">
                <button type="button" className="px-3 py-3 text-lg" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="-">
                  −
                </button>
                <span className="w-8 text-center">{qty}</span>
                <button type="button" className="px-3 py-3 text-lg" onClick={() => setQty((q) => Math.min(variant?.stock ?? 10, q + 1))} aria-label="+">
                  +
                </button>
              </div>
              <button type="button" onClick={addToCart} className="flex-1 rounded-lg bg-primary py-3 text-base font-bold text-white transition hover:opacity-90 active:scale-[.99]">
                {t("أضف للسلة", "Add to cart")}
              </button>
            </div>
            {hint && <p className="text-sm text-red-600">{hint}</p>}
          </div>
        )}

        <div className="divide-y rounded-2xl border text-sm">
          <details className="group p-4" open>
            <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
              🚚 {t("التوصيل والدفع", "Delivery & payment")}
              <span className="transition group-open:rotate-180">⌄</span>
            </summary>
            <ul className="mt-3 space-y-1 text-neutral-700">
              {zones.map((z) => (
                <li key={z.id} className="flex justify-between">
                  <span>{locale === "ar" ? z.nameAr : z.nameEn}</span>
                  <span className="font-medium">{formatPrice(z.price, settings.currency, locale)}</span>
                </li>
              ))}
              <li className="pt-2 text-neutral-500">💵 {t("الدفع نقداً عند الاستلام", "Pay cash on delivery")}</li>
            </ul>
          </details>
          <details className="group p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
              🔁 {t("سياسة التبديل", "Exchange policy")}
              <span className="transition group-open:rotate-180">⌄</span>
            </summary>
            <p className="mt-3 text-neutral-700">
              {t(
                `بتقدر تبدّل المقاس إذا بلّغتنا خلال ${settings.exchangeDays === 1 ? "يوم" : `${settings.exchangeDays} أيام`} من استلام الطلب. ما في إرجاع مصاري، وتوصيل التبديل على الزبون.`,
                `You can exchange the size if you tell us within ${settings.exchangeDays} day(s) of delivery. No refunds; exchange delivery is paid by the customer.`,
              )}
            </p>
          </details>
          {description && (
            <details className="group p-4" open>
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
                {t("الوصف", "Description")}
                <span className="transition group-open:rotate-180">⌄</span>
              </summary>
              <p className="mt-3 whitespace-pre-line leading-relaxed text-neutral-700">{description}</p>
            </details>
          )}
        </div>

        <div className="flex flex-wrap gap-3 text-sm">
          {settings.whatsapp && (
            <a
              href={waLink(settings.whatsapp, `${t("مرحبا، بسأل عن", "Hi, I'm asking about")}: ${name}\n${shareUrl}`)}
              target="_blank"
              rel="noopener"
              className="btn-secondary"
            >
              💬 {t("اسأل على واتساب", "Ask on WhatsApp")}
            </a>
          )}
          <ShareButton url={shareUrl} title={name} />
        </div>
      </div>

      {lightbox && mainImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90" onClick={() => setLightbox(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img(mainImage.url, 1800)} alt={name} className="max-h-full max-w-full object-contain" />
          <button type="button" className="absolute end-4 top-4 text-3xl text-white" aria-label={t("إغلاق", "Close")}>
            ×
          </button>
          {images.length > 1 && (
            <div className="absolute inset-x-0 bottom-6 flex justify-center gap-4" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="rounded-full bg-white/20 px-4 py-2 text-white" onClick={() => setImageIdx((i) => (i - 1 + images.length) % images.length)}>
                ‹
              </button>
              <button type="button" className="rounded-full bg-white/20 px-4 py-2 text-white" onClick={() => setImageIdx((i) => (i + 1) % images.length)}>
                ›
              </button>
            </div>
          )}
        </div>
      )}

      {guideOpen && product.sizeChart && (
        <SizeDialog
          chart={product.sizeChart}
          initialTab={settings.sizeAssistant ? guideOpen : "guide"}
          assistant={settings.sizeAssistant}
          onClose={() => setGuideOpen(false)}
          onPick={(size) => {
            const val = sizeAttr?.values.find((v) => v.valueEn.toLowerCase() === size.toLowerCase() || v.valueAr === size);
            if (val && sizeAttr) setSelected((s) => ({ ...s, [sizeAttr.id]: val.id }));
            setGuideOpen(false);
          }}
          availableSizes={sizeAttr ? sizeAttr.values.filter((v) => available(sizeAttr.id, v.id)).map((v) => v.valueEn.toLowerCase()) : []}
        />
      )}
    </div>
  );
}

function ShareButton({ url, title }: { url: string; title: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary"
      onClick={async () => {
        try {
          if (navigator.share) await navigator.share({ title, url });
          else {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }
        } catch {}
      }}
    >
      🔗 {copied ? t("انتسخ الرابط ✓", "Link copied ✓") : t("مشاركة", "Share")}
    </button>
  );
}

function NotifyMe({ variantId }: { variantId: number | null }) {
  const t = useT();
  const [contact, setContact] = useState("");
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const [pending, start] = useTransition();
  if (!variantId)
    return <p className="rounded-lg bg-neutral-100 p-4 text-center font-medium">{t("نفدت الكمية", "Sold out")}</p>;
  if (state === "done")
    return <p className="rounded-lg bg-green-50 p-4 text-sm text-green-800">✓ {t("تمام! رح نخبرك أول ما يتوفر.", "Done! We'll let you know when it's back.")}</p>;
  return (
    <form
      className="space-y-2 rounded-xl border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setState((await requestBackInStock(variantId, contact)).ok ? "done" : "error"));
      }}
    >
      <p className="font-semibold">{t("هالمقاس خلصان", "This size is sold out")}</p>
      <p className="text-sm text-neutral-600">{t("اترك رقمك أو إيميلك ومنخبرك لما يرجع.", "Leave your phone or email and we'll tell you when it's back.")}</p>
      <div className="flex gap-2">
        <input value={contact} onChange={(e) => setContact(e.target.value)} required placeholder={t("رقم الهاتف أو الإيميل", "Phone or email")} dir="ltr" className="input" />
        <button className="btn-primary shrink-0" disabled={pending}>
          {t("خبّرني", "Notify me")}
        </button>
      </div>
      {state === "error" && <p className="text-xs text-red-600">{t("تأكد من الرقم أو الإيميل", "Check the phone or email")}</p>}
    </form>
  );
}

function SizeDialog({
  chart,
  initialTab,
  onClose,
  onPick,
  availableSizes,
  assistant,
}: {
  chart: NonNullable<ProductDetail["sizeChart"]>;
  initialTab: "guide" | "assistant";
  assistant: boolean;
  onClose: () => void;
  onPick: (size: string) => void;
  availableSizes: string[];
}) {
  const t = useT();
  const locale = useLocale();
  const [tab, setTab] = useState(initialTab);
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [fit, setFit] = useState<Fit>("regular");
  const hasHeights = chartHasHeights(chart);
  const hasWeights = chartHasWeights(chart);
  const hasRanges = assistant && (hasHeights || hasWeights);
  const result = recommendSize(chart, Number(height), Number(weight), fit);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div className="flex gap-1 rounded-lg bg-neutral-100 p-1 text-sm">
            {hasRanges && (
              <button type="button" onClick={() => setTab("assistant")} className={`rounded-md px-3 py-1.5 ${tab === "assistant" ? "bg-white font-semibold shadow-sm" : ""}`}>
                {t("ساعدني أختار", "Find my size")}
              </button>
            )}
            <button type="button" onClick={() => setTab("guide")} className={`rounded-md px-3 py-1.5 ${tab === "guide" || !hasRanges ? "bg-white font-semibold shadow-sm" : ""}`}>
              {t("جدول المقاسات", "Size chart")}
            </button>
          </div>
          <button type="button" onClick={onClose} className="text-2xl" aria-label={t("إغلاق", "Close")}>
            ×
          </button>
        </div>

        {tab === "assistant" && hasRanges ? (
          <div className="space-y-4">
            <div className={`grid gap-3 ${hasHeights && hasWeights ? "grid-cols-2" : "grid-cols-1"}`}>
              {hasHeights && (
                <label className="space-y-1 text-sm">
                  <span className="font-medium">{t("طولك (سم)", "Height (cm)")}</span>
                  <input type="number" inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value)} placeholder="175" className="input" />
                </label>
              )}
              {hasWeights && (
                <label className="space-y-1 text-sm">
                  <span className="font-medium">{t("وزنك (كغ)", "Weight (kg)")}</span>
                  <input type="number" inputMode="numeric" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="70" className="input" />
                </label>
              )}
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">{t("كيف بتحب اللبسة؟", "How do you like it to fit?")}</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["tight", "ضيقة", "Tight"],
                    ["regular", "عادية", "Regular"],
                    ["loose", "واسعة", "Loose"],
                  ] as const
                ).map(([k, ar, en]) => (
                  <button key={k} type="button" onClick={() => setFit(k)} className={`rounded-lg border py-2 text-sm ${fit === k ? "border-primary bg-primary text-white" : ""}`}>
                    {t(ar, en)}
                  </button>
                ))}
              </div>
            </div>
            {result ? (
              <div className="rounded-xl bg-primary/5 p-4 text-center">
                <p className="text-sm text-neutral-600">{t("المقاس المناسب إلك", "Your recommended size")}</p>
                <p className="my-1 text-4xl font-bold text-primary">{result.size}</p>
                {!availableSizes.includes(result.size.toLowerCase()) && <p className="text-sm text-amber-700">{t("هالمقاس خلصان حالياً بهاللون", "This size is currently out of stock in this color")}</p>}
                <button type="button" onClick={() => onPick(result.size)} className="btn-primary mt-3">
                  {t("اختار هالمقاس", "Select this size")}
                </button>
              </div>
            ) : (
              <p className="text-center text-sm text-neutral-500">
                {hasHeights && hasWeights ? t("دخّل طولك ووزنك", "Enter your height and weight") : hasHeights ? t("دخّل طولك", "Enter your height") : t("دخّل وزنك", "Enter your weight")}
              </p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-center text-sm">
              <thead>
                <tr className="bg-neutral-50">
                  <th className="p-2">{t("المقاس", "Size")}</th>
                  {chart.columns.map((c) => (
                    <th key={c.key} className="p-2">
                      {locale === "ar" ? c.labelAr : c.labelEn}
                    </th>
                  ))}
                  {hasHeights && <th className="p-2">{t("طول الشخص", "Height")}</th>}
                  {hasWeights && <th className="p-2">{t("الوزن (كغ)", "Weight (kg)")}</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {chart.rows.map((r) => (
                  <tr key={r.size}>
                    <td className="p-2 font-bold">{r.size}</td>
                    {chart.columns.map((c) => (
                      <td key={c.key} className="p-2">
                        {r.values[c.key] ?? "—"}
                      </td>
                    ))}
                    {hasHeights && (
                      <td className="p-2 text-xs" dir="ltr">
                        {r.heightMin ?? ""}–{r.heightMax ?? ""}
                      </td>
                    )}
                    {hasWeights && (
                      <td className="p-2 text-xs" dir="ltr">
                        {r.weightMin ?? ""}–{r.weightMax ?? ""}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-neutral-500">{t("القياسات بالسنتيمتر", "Measurements in cm")}</p>
            <p className="mt-1 text-xs text-neutral-500">{t("القياسات للقطعة وهي ممدودة، وممكن تختلف ±1–2 سم", "Garment measured flat; may vary by ±1–2 cm")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
