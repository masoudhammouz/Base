"use client";

import { useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { Link } from "@/i18n/navigation";
import type { Zone } from "@/lib/catalog";
import { useT } from "@/lib/use-t";
import { productImg } from "@/lib/images";
import { formatPrice, normalizePhone, phoneError } from "@/lib/utils";
import { byLocale } from "@/lib/localized";
import { MAX_PIECES_PER_ORDER, MAX_QTY_PER_LINE } from "@/lib/order-limits";
import { cartSavings, useFreshCart, wasPrice } from "../cart/cart-view";
import { checkCoupon, placeOrder } from "../actions";
import { Loader } from "@/custom/Loader";
import { addressError, addressLabels, addressProblems, cityArea, type AddressField } from "@/lib/address";
import { BostaLocationPicker, type PickerLocation } from "./bosta-location-picker";
import { storeLocale } from "@/i18n/routing";

type Address = { id: number; label: string | null; zoneId: number | null; city: string | null; area: string | null; address: string };
type FieldKey = "name" | "phone" | "altPhone" | "zoneId" | "bostaSubAreaId" | AddressField;

export function CheckoutForm({
  zones,
  currency,
  customer,
  addresses,
  initialZone,
  citySuggestions = {},
  bostaLocations = null,
}: {
  zones: Zone[];
  currency: string;
  customer: { name: string; phone: string; email: string | null } | null;
  addresses: Address[];
  initialZone: number | null;
  /** Cities from past orders per zone id (datalist; free text is still allowed). */
  citySuggestions?: Record<number, string[]>;
  /** Bosta checkout (src/lib/bosta/checkout.ts): one "Full address" list instead of zone + city + neighbourhood. null = the normal form. */
  bostaLocations?: PickerLocation[] | null;
}) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const cart = useFreshCart();
  const first = addresses[0];

  // Bosta checkout: a saved address matches an option by its names (city = area, neighbourhood = sub-area).
  const bostaMatch = (city: string | null, area: string | null) =>
    bostaLocations?.find((l) => l.areaName === (city ?? "").trim() && l.name === (area ?? "").trim()) ?? null;
  const firstBosta = first ? bostaMatch(first.city, first.area) : null;

  const [f, setF] = useState({
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    altPhone: "",
    zoneId: bostaLocations ? (firstBosta?.zoneId ?? 0) : (first?.zoneId ?? initialZone ?? (zones.length === 1 ? zones[0].id : 0)),
    city: first?.city ?? "",
    area: first?.area ?? "",
    address: first?.address ?? "",
    note: "",
  });
  const [bostaId, setBostaId] = useState<number | null>(firstBosta?.id ?? null);
  const chooseBosta = (l: PickerLocation | null) => {
    setBostaId(l?.id ?? null);
    if (l) setF((s) => ({ ...s, zoneId: l.zoneId, city: l.areaName, area: l.name }));
    setBadFields((b) => b.filter((x) => x !== "bostaSubAreaId" && x !== "zoneId" && x !== "city" && x !== "area"));
  };
  const [saveAddress, setSaveAddress] = useState(!!customer && !addresses.length);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; discount: number; freeShipping: boolean } | null>(null);
  const [couponMsg, setCouponMsg] = useState("");
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [badFields, setBadFields] = useState<string[]>([]);
  const L = addressLabels(t);
  const fieldMsg = (k: string): string | null => {
    if (!badFields.includes(k)) return null;
    if (k === "city" || k === "area" || k === "address") return addressError(k, t);
    if (k === "zoneId") return t("اختار منطقة التوصيل", "Select your delivery zone");
    if (k === "bostaSubAreaId") return t("اختار عنوانك من القائمة", "Choose your address from the list");
    if (k === "name") return t("اكتب اسمك الكامل", "Enter your full name");
    if (k === "phone" || k === "altPhone") return phoneError(t);
    return null;
  };
  /** Error text under a field, linked with aria-describedby. */
  const fieldNote = (k: FieldKey) => {
    const m = fieldMsg(k);
    return m ? (
      <span id={`err-${k}`} className="block text-xs font-medium text-red-600">
        {m}
      </span>
    ) : null;
  };
  const aria = (k: FieldKey) => (badFields.includes(k) ? { "aria-invalid": true, "aria-describedby": `err-${k}` } : {});
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setF((s) => ({ ...s, [k]: k === "zoneId" ? Number(e.target.value) : e.target.value }));
    // Typing in a field clears its error.
    setBadFields((b) => (b.includes(k) ? b.filter((x) => x !== k) : b));
  };

  if (!cart.ready || !cart.checked) return <Loader locale={locale} size="md" />;
  if (!cart.items.length)
    return (
      <div className="py-16 text-center">
        <p className="mb-4 text-neutral-600">{t("السلة فاضية", "Your cart is empty")}</p>
        <Link href="/shop" className="btn-primary">
          {t("تسوّق الآن", "Start shopping")}
        </Link>
      </div>
    );

  const subtotal = cart.items.reduce((s, i) => s + Number(i.price) * i.qty, 0);
  const discount = coupon ? Math.min(subtotal, coupon.discount) : 0;
  const saved = cartSavings(cart.items);
  const zone = zones.find((z) => z.id === f.zoneId);
  const freeByThreshold = zone?.freeShippingThreshold && subtotal - discount >= Number(zone.freeShippingThreshold);
  const fee = zone ? (coupon?.freeShipping || freeByThreshold ? 0 : Number(zone.price)) : 0;
  const total = subtotal - discount + fee;
  const cls = (k: string) => `input ${badFields.includes(k) ? "border-red-500 ring-2 ring-red-100" : ""}`;

  const applyCoupon = () =>
    start(async () => {
      setCouponMsg("");
      const r = await checkCoupon(
        couponInput,
        cart.items.map((i) => ({ variantId: i.variantId, qty: i.qty })),
      );
      if (r.ok) {
        setCoupon({ code: r.code, discount: r.discount, freeShipping: r.freeShipping });
        setCouponMsg(t("تم تطبيق الكوبون ✓", "Coupon applied ✓"));
      } else {
        setCoupon(null);
        setCouponMsg(
          r.reason === "min_order"
            ? t(`الحد الأدنى للطلب ${r.minOrder}`, `Minimum order ${r.minOrder}`, `מינימום להזמנה: ${r.minOrder}`)
            : r.reason === "sale_items"
              ? t("الكوبون ما بينطبق على المنتجات المخفّضة", "This coupon doesn't apply to discounted items")
              : r.reason === "expired"
              ? t("الكوبون منتهي", "Coupon expired")
              : r.reason === "used_up"
                ? t("الكوبون استُخدم بالكامل", "Coupon fully used")
                : t("الكوبون غير صحيح", "Invalid coupon"),
        );
      }
    });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBadFields([]);
    // Same rules as the server (which checks again).
    const bad: string[] = [];
    if (f.name.trim().length < 2) bad.push("name");
    if (!normalizePhone(f.phone)) bad.push("phone");
    if (f.altPhone.trim() && !normalizePhone(f.altPhone)) bad.push("altPhone");
    if (bostaLocations) {
      if (!bostaId) bad.push("bostaSubAreaId");
      if (addressProblems(f).includes("address")) bad.push("address");
    } else {
      if (!f.zoneId) bad.push("zoneId");
      bad.push(...addressProblems(f));
    }
    if (bad.length) {
      setBadFields(bad);
      setError(t("في حقول ناقصة، شوف الملاحظات الحمرا", "Some fields need attention — see the notes in red"));
      document.getElementById(bad[0] === "zoneId" ? "f-zone" : bad[0] === "bostaSubAreaId" ? "f-bosta" : `f-${bad[0]}`)?.focus();
      return;
    }
    start(async () => {
      const r = await placeOrder({
        lines: cart.items.map((i) => ({ variantId: i.variantId, qty: i.qty, sizeRecommended: i.sizeRecommended })),
        ...f,
        ...(bostaLocations && bostaId ? { bostaSubAreaId: bostaId } : {}),
        couponCode: coupon?.code,
        saveAddress,
        email: customer?.email ?? undefined,
        locale: storeLocale(locale),
      });
      if (r.ok) {
        try {
          (window as unknown as { fbq?: (...a: unknown[]) => void }).fbq?.("track", "Purchase", { value: total, currency });
        } catch {}
        cart.clear();
        router.push(r.url);
        return;
      }
      const msgs: Record<string, string> = {
        phone: phoneError(t),
        zone: t("اختار منطقة التوصيل", "Select your delivery area"),
        empty: t("السلة فاضية", "Your cart is empty"),
        coupon: t("الكوبون ما عاد صالح", "The coupon is no longer valid"),
        out_of_stock: t("في قطع ما عادت متوفرة بالكمية المطلوبة. راجع السلة.", "Some items are no longer available in that quantity. Please review your cart."),
        rate: t("محاولات كثيرة، جرّب بعد شوي", "Too many attempts, try again shortly"),
        limit: t(
          `الحد الأقصى ${MAX_QTY_PER_LINE} قطع من نفس الصنف و${MAX_PIECES_PER_ORDER} قطعة بالطلب. للكميات الأكبر تواصل معنا.`,
          `Max ${MAX_QTY_PER_LINE} pieces of one item and ${MAX_PIECES_PER_ORDER} pieces per order. For larger quantities, contact us.`, `עד ${MAX_QTY_PER_LINE} יחידות מאותו פריט ועד ${MAX_PIECES_PER_ORDER} יחידות בהזמנה. לכמויות גדולות יותר צרו איתנו קשר.`,
        ),
        pending: t("عندك طلبات لسا قيد المراجعة. تواصل معنا لتكمّل طلب جديد.", "You have orders still under review. Contact us to place a new one."),
        blocked: t("ما قدرنا نكمّل الطلب. تواصل معنا.", "We couldn't complete the order. Please contact us."),
        invalid: t("راجع الحقول المطلوبة", "Please check the required fields"),
      };
      setError(msgs[r.error] ?? msgs.invalid);
      setErrorCode(r.error);
      if (r.error === "phone") setBadFields([r.details === "altPhone" ? "altPhone" : "phone"]);
      if (r.error === "zone") setBadFields(["zoneId"]);
      if (r.error === "invalid" && Array.isArray(r.details)) setBadFields(r.details.map(String));
      if (r.error === "coupon") setCoupon(null);
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-5">
        {!customer && (
          <p className="rounded-xl bg-neutral-50 p-3 text-sm text-neutral-600">
            {t("عندك حساب؟", "Have an account?")}{" "}
            <Link href={`/account/login?next=/${locale}/checkout`} className="link font-medium">
              {t("سجّل دخول", "Log in")}
            </Link>{" "}
            {t("— أو كمّل بدون حساب.", "— or continue as a guest.")}
          </p>
        )}

        <section className="space-y-4 rounded-2xl border p-5">
          <h2 className="font-semibold">{t("معلوماتك", "Your details")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm sm:col-span-2">
              <span className="font-medium">{t("الاسم الكامل", "Full name")} *</span>
              <input id="f-name" value={f.name} onChange={set("name")} autoComplete="name" className={cls("name")} {...aria("name")} />
              {fieldNote("name")}
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">{t("رقم الهاتف", "Phone")} *</span>
              <input id="f-phone" value={f.phone} onChange={set("phone")} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="059xxxxxxx" className={cls("phone")} {...aria("phone")} />
              {fieldNote("phone")}
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">{t("رقم إضافي (اختياري)", "Alternative phone (optional)")}</span>
              <input id="f-altPhone" value={f.altPhone} onChange={set("altPhone")} type="tel" inputMode="tel" dir="ltr" className={cls("altPhone")} {...aria("altPhone")} />
              {fieldNote("altPhone")}
            </label>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border p-5">
          <h2 className="font-semibold">{t("عنوان التوصيل", "Delivery address")}</h2>
          {addresses.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {addresses.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setF((s) => ({ ...s, zoneId: a.zoneId ?? s.zoneId, city: a.city ?? "", area: a.area ?? "", address: a.address }));
                    setBadFields([]);
                    if (bostaLocations) chooseBosta(bostaMatch(a.city, a.area));
                  }}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-start text-xs ${f.address === a.address && f.city === (a.city ?? "") ? "border-primary bg-primary/5" : ""}`}
                >
                  <b>{a.label || cityArea(a) || a.city}</b>
                  <span className="block max-w-48 truncate text-neutral-500">{a.address}</span>
                </button>
              ))}
            </div>
          )}
          {bostaLocations ? (
            <div className="space-y-1 text-sm">
              <label htmlFor="f-bosta" className="block font-medium">
                {L.fullAddress} *
              </label>
              <BostaLocationPicker
                inputId="f-bosta"
                locations={bostaLocations}
                value={bostaId}
                onChange={chooseBosta}
                invalid={badFields.includes("bostaSubAreaId")}
                describedBy={badFields.includes("bostaSubAreaId") ? "err-bostaSubAreaId" : undefined}
              />
              {zone && bostaId && (
                <p className="text-xs text-neutral-500">
                  {t("التوصيل", "Delivery")}: {formatPrice(zone.price, currency, locale)}
                  {zone.estimatedDaysMin ? ` · ${zone.estimatedDaysMin}${zone.estimatedDaysMax ? `–${zone.estimatedDaysMax}` : ""} ${t("أيام", "days")}` : ""}
                </p>
              )}
              {fieldNote("bostaSubAreaId")}
            </div>
          ) : (
          <>
          <fieldset id="f-zone" tabIndex={-1} className="space-y-1" {...aria("zoneId")}>
          <legend className="mb-2 text-sm font-medium">{L.zone} *</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {zones.map((z) => (
              <label key={z.id} className={`flex cursor-pointer flex-col rounded-xl border p-3 text-sm ${f.zoneId === z.id ? "border-primary bg-primary/5" : ""} ${badFields.includes("zoneId") ? "border-red-400" : ""}`}>
                <span className="flex items-center gap-2">
                  <input type="radio" name="zone" value={z.id} checked={f.zoneId === z.id} onChange={set("zoneId")} />
                  <span className="font-medium">{byLocale(locale, z.nameAr, z.nameEn)}</span>
                </span>
                <span className="ms-6 text-neutral-500">
                  {formatPrice(z.price, currency, locale)}
                  {z.estimatedDaysMin ? ` · ${z.estimatedDaysMin}${z.estimatedDaysMax ? `–${z.estimatedDaysMax}` : ""} ${t("أيام", "days")}` : ""}
                </span>
              </label>
            ))}
          </div>
          {fieldNote("zoneId")}
          </fieldset>
          </>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
          {!bostaLocations && (
          <>
            <label className="space-y-1 text-sm">
              <span className="font-medium">{L.city} *</span>
              <input
                id="f-city"
                value={f.city}
                onChange={set("city")}
                list="city-suggestions"
                autoComplete="address-level2"
                enterKeyHint="next"
                className={cls("city")}
                {...aria("city")}
              />
              <datalist id="city-suggestions">
                {(citySuggestions[f.zoneId] ?? []).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              {fieldNote("city")}
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">{L.area} *</span>
              <input id="f-area" value={f.area} onChange={set("area")} autoComplete="address-level3" enterKeyHint="next" className={cls("area")} {...aria("area")} />
              {fieldNote("area")}
            </label>
          </>
          )}
            <label className="space-y-1 text-sm sm:col-span-2">
              <span className="font-medium">{bostaLocations ? L.customerAddress : L.address} *</span>
              <input id="f-address" value={f.address} onChange={set("address")} autoComplete="street-address" placeholder={L.addressHint} className={cls("address")} {...aria("address")} />
              {fieldNote("address")}
            </label>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{L.notes}</span>
            <textarea value={f.note} onChange={set("note")} rows={2} className="input" />
          </label>
          {customer && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} />
              {t("احفظ العنوان بحسابي", "Save this address to my account")}
            </label>
          )}
        </section>
      </div>

      <aside className="h-fit space-y-4 rounded-2xl border bg-neutral-50 p-5 lg:sticky lg:top-20">
        <h2 className="font-semibold">{t("ملخص الطلب", "Order summary")}</h2>
        <ul className="space-y-3">
          {cart.items.map((i) => (
            <li key={i.variantId} className="flex gap-3 text-sm">
              <div className="relative shrink-0">
                {i.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={productImg(i.image, 120)} alt="" loading="lazy" className="h-16 w-12 rounded-md bg-neutral-100 object-cover" />
                ) : (
                  <div className="h-16 w-12 rounded-md bg-neutral-200" />
                )}
                <span className="absolute -end-2 -top-2 flex size-5 items-center justify-center rounded-full bg-neutral-700 text-[11px] text-white">{i.qty}</span>
              </div>
              <div className="flex-1">
                <p className="line-clamp-1">{byLocale(locale, i.nameAr, i.nameEn, i.nameHe)}</p>
                <p className="text-xs text-neutral-500">{byLocale(locale, i.labelAr, i.labelEn)}</p>
              </div>
              <span className="flex flex-col items-end">
                <span>{formatPrice(Number(i.price) * i.qty, currency, locale)}</span>
                {wasPrice(i) && <span className="text-xs text-neutral-400 line-through">{formatPrice(wasPrice(i)! * i.qty, currency, locale)}</span>}
              </span>
            </li>
          ))}
        </ul>

        <div className="flex gap-2">
          <input value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} placeholder={t("كود الخصم", "Discount code")} dir="ltr" className="input" />
          <button type="button" onClick={applyCoupon} disabled={!couponInput || pending} className="btn-secondary shrink-0">
            {t("تطبيق", "Apply")}
          </button>
        </div>
        {couponMsg && <p className={`text-xs ${coupon ? "text-green-700" : "text-red-600"}`}>{couponMsg}</p>}

        <dl className="space-y-2 border-t pt-3 text-sm">
          <div className="flex justify-between">
            <dt>{t("المجموع", "Subtotal")}</dt>
            <dd>{formatPrice(subtotal, currency, locale)}</dd>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-green-700">
              <dt>
                {t("الخصم", "Discount")} ({coupon?.code})
              </dt>
              <dd>-{formatPrice(discount, currency, locale)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>{t("التوصيل", "Delivery")}</dt>
            <dd>{!zone ? "—" : fee === 0 ? t("مجاني", "Free") : formatPrice(fee, currency, locale)}</dd>
          </div>
          <div className="flex justify-between border-t pt-2 text-lg font-bold">
            <dt>{t("الإجمالي", "Total")}</dt>
            <dd>{formatPrice(total, currency, locale)}</dd>
          </div>
          {saved + discount > 0 && (
            <p className="rounded-lg bg-green-50 p-2 text-center text-sm font-medium text-green-700">
              🎉 {t(`وفّرت ${formatPrice(saved + discount, currency, locale)}`, `You saved ${formatPrice(saved + discount, currency, locale)}`, `חסכתם ${formatPrice(saved + discount, currency, locale)}`)}
            </p>
          )}
        </dl>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
            {errorCode === "out_of_stock" && (
              <>
                {" "}
                <Link href="/cart" className="font-medium underline">
                  {t("روح للسلة", "Go to cart")}
                </Link>
              </>
            )}
          </p>
        )}
        <button type="submit" disabled={pending} className="w-full rounded-lg bg-primary py-3.5 text-base font-bold text-white transition hover:opacity-90 disabled:opacity-60">
          {pending ? t("جارٍ إرسال الطلب…", "Placing order…") : t("تأكيد الطلب — الدفع عند الاستلام", "Place order — cash on delivery")}
        </button>
      </aside>
    </form>
  );
}
