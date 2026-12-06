"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Zone } from "@/lib/catalog";
import { useT } from "@/lib/use-t";
import { productImg } from "@/lib/images";
import { formatPrice } from "@/lib/utils";
import { byLocale } from "@/lib/localized";
import { MAX_QTY_PER_LINE } from "@/lib/order-limits";
import { useCart, type CartItem } from "@/components/store/cart";
import { refreshCart } from "../actions";
import { EmptyCart } from "@/custom/EmptyCart";
import { Loader } from "@/custom/Loader";

/** Re-prices the cart from the server: current price, stock, availability. */
export function useFreshCart() {
  const cart = useCart();
  const [checked, setChecked] = useState(false);
  const [notices, setNotices] = useState<string[]>([]);
  const t = useT();
  const locale = useLocale();

  useEffect(() => {
    if (!cart.ready || checked) return;
    if (!cart.items.length) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- nothing to refresh
      setChecked(true);
      return;
    }
    (async () => {
      const fresh = await refreshCart(cart.items.map((i) => ({ variantId: i.variantId, qty: i.qty })));
      if (!fresh) {
        // Too many requests: keep the cart as it is (prices are checked again when ordering).
        setChecked(true);
        return;
      }
      const byId = new Map(fresh.map((f) => [f.variantId, f]));
      const msgs: string[] = [];
      const next: CartItem[] = [];
      for (const it of cart.items) {
        const f = byId.get(it.variantId);
        const nm = byLocale(locale, it.nameAr, it.nameEn, it.nameHe);
        if (!f || f.available === 0) {
          msgs.push(t(`«${nm}» ما عاد متوفر وانشال من السلة`, `"${nm}" is no longer available and was removed`, `«${nm}» כבר לא זמין והוסר מהסל`));
          continue;
        }
        const qty = Math.min(it.qty, f.available);
        if (qty < it.qty) msgs.push(t(`«${nm}»: المتوفر ${f.available} بس`, `"${nm}": only ${f.available} available`, `«${nm}»: נשארו רק ${f.available} במלאי`));
        next.push({ ...it, qty, price: f.unitPrice, regularPrice: f.regularPrice, max: Math.min(f.available, MAX_QTY_PER_LINE), image: it.image ?? f.image });
      }
      cart.replace(next);
      setNotices(msgs);
      setChecked(true);
    })();
  }, [cart, checked, locale, t]);

  return { ...cart, checked, notices };
}

/** Regular unit price when the line is in a sale, else null. */
export function wasPrice(i: CartItem) {
  return i.regularPrice && Number(i.regularPrice) > Number(i.price) ? Number(i.regularPrice) : null;
}

/** "You saved X" from automatic sales. */
export function cartSavings(items: CartItem[]) {
  return Math.round(items.reduce((s, i) => s + ((wasPrice(i) ?? Number(i.price)) - Number(i.price)) * i.qty, 0) * 100) / 100;
}

export function CartView({ zones, currency }: { zones: Zone[]; currency: string }) {
  const t = useT();
  const locale = useLocale();
  const cart = useFreshCart();
  const [zoneId, setZoneId] = useState<number | null>(null);

  if (!cart.ready) return <Loader locale={locale} size="sm" />;
  if (!cart.items.length) return <EmptyCart locale={locale} />;

  const subtotal = cart.items.reduce((s, i) => s + Number(i.price) * i.qty, 0);
  const saved = cartSavings(cart.items);
  const zone = zones.find((z) => z.id === zoneId);
  const free = zone?.freeShippingThreshold && subtotal >= Number(zone.freeShippingThreshold);
  const fee = zone ? (free ? 0 : Number(zone.price)) : null;
  const nextFree = zone?.freeShippingThreshold && !free ? Number(zone.freeShippingThreshold) - subtotal : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        {cart.notices.map((n) => (
          <p key={n} className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            {n}
          </p>
        ))}
        {cart.items.map((i) => (
          <div key={i.variantId} className="flex gap-3 rounded-2xl border p-3">
            <Link href={`/products/${i.slug}`} className="shrink-0">
              {i.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={productImg(i.image, 200)} alt="" loading="lazy" className="h-28 w-21 rounded-lg bg-neutral-100 object-cover" />
              ) : (
                <div className="h-28 w-21 rounded-lg bg-neutral-100" />
              )}
            </Link>
            <div className="flex flex-1 flex-col justify-between">
              <div>
                <Link href={`/products/${i.slug}`} className="font-medium hover:underline">
                  {byLocale(locale, i.nameAr, i.nameEn, i.nameHe)}
                </Link>
                <p className="text-sm text-neutral-500">{byLocale(locale, i.labelAr, i.labelEn)}</p>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center rounded-lg border">
                  <button type="button" className="px-3 py-1.5" onClick={() => cart.setQty(i.variantId, i.qty - 1)} aria-label="-">
                    −
                  </button>
                  <span className="w-8 text-center text-sm">{i.qty}</span>
                  <button type="button" className="px-3 py-1.5" onClick={() => cart.setQty(i.variantId, i.qty + 1)} disabled={i.qty >= i.max} aria-label="+">
                    +
                  </button>
                </div>
                <span className="flex flex-col items-end">
                  <span className={`font-bold ${wasPrice(i) ? "text-accent" : ""}`}>{formatPrice(Number(i.price) * i.qty, currency, locale)}</span>
                  {wasPrice(i) && <span className="text-xs text-neutral-400 line-through">{formatPrice(wasPrice(i)! * i.qty, currency, locale)}</span>}
                </span>
              </div>
            </div>
            <button type="button" onClick={() => cart.remove(i.variantId)} className="self-start p-1 text-neutral-400 hover:text-red-600" aria-label={t("حذف", "Remove")}>
              ×
            </button>
          </div>
        ))}
      </div>

      <aside className="h-fit space-y-4 rounded-2xl border bg-neutral-50 p-5 lg:sticky lg:top-20">
        <label className="block space-y-1 text-sm">
          <span className="font-medium">{t("احسب التوصيل لمنطقتك", "Estimate delivery")}</span>
          <select value={zoneId ?? ""} onChange={(e) => setZoneId(Number(e.target.value) || null)} className="input">
            <option value="">{t("اختار المنطقة", "Select your area")}</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {byLocale(locale, z.nameAr, z.nameEn)} — {formatPrice(z.price, currency, locale)}
              </option>
            ))}
          </select>
        </label>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt>{t("المجموع", "Subtotal")}</dt>
            <dd>{formatPrice(subtotal, currency, locale)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>{t("التوصيل", "Delivery")}</dt>
            <dd>{fee === null ? "—" : fee === 0 ? t("مجاني", "Free") : formatPrice(fee, currency, locale)}</dd>
          </div>
          {nextFree !== null && nextFree > 0 && (
            <p className="rounded-lg bg-white p-2 text-xs text-primary">
              {t(`ضيف ${formatPrice(nextFree, currency, locale)} وخذ التوصيل مجاني`, `Add ${formatPrice(nextFree, currency, locale)} for free delivery`, `הוסיפו עוד ${formatPrice(nextFree, currency, locale)} וקבלו משלוח חינם`)}
            </p>
          )}
          <div className="flex justify-between border-t pt-2 text-base font-bold">
            <dt>{t("الإجمالي", "Total")}</dt>
            <dd>{formatPrice(subtotal + (fee ?? 0), currency, locale)}</dd>
          </div>
          {saved > 0 && (
            <p className="rounded-lg bg-green-50 p-2 text-center text-sm font-medium text-green-700">
              🎉 {t(`وفّرت ${formatPrice(saved, currency, locale)}`, `You saved ${formatPrice(saved, currency, locale)}`, `חסכתם ${formatPrice(saved, currency, locale)}`)}
            </p>
          )}
        </dl>
        <Link href={zoneId ? `/checkout?zone=${zoneId}` : "/checkout"} className="btn-primary w-full py-3 text-base">
          {t("متابعة لبيانات التوصيل", "Continue to delivery details")}
          <span aria-hidden="true">{t("←", "→")}</span>
        </Link>
        <p className="text-center text-xs text-neutral-500">💵 {t("الدفع عند الاستلام", "Cash on delivery")}</p>
      </aside>
    </div>
  );
}
