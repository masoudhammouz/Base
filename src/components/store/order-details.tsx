import { asc, eq } from "drizzle-orm";
import { cityArea } from "@/lib/address";
import { db, schema } from "@/db";
import { STATUS_LABELS } from "@/lib/orders";
import { formatDate, formatPrice } from "@/lib/utils";
import { byLocale } from "@/lib/localized";
import { tr } from "@/lib/t";

function withinExchangeWindow(deliveredAt: Date | null, days: number) {
  return !!deliveredAt && Date.now() < deliveredAt.getTime() + days * 86400_000;
}

const FLOW = ["pending", "confirmed", "processing", "shipped", "delivered"] as const;

/** Customer-facing order view (used by guest link and account). */
export async function OrderDetails({
  orderId,
  locale,
  currency,
  exchangeDays,
  exchangeForm,
  flash,
}: {
  orderId: number;
  locale: string;
  currency: string;
  exchangeDays: number;
  exchangeForm?: React.ReactNode;
  flash?: string;
}) {
  const t = tr(locale);
  const order = await db.query.orders.findFirst({
    where: eq(schema.orders.id, orderId),
    with: { items: true, zone: true, history: { orderBy: [asc(schema.orderStatusHistory.createdAt)] } },
  });
  if (!order) return null;
  const idx = FLOW.indexOf(order.status as (typeof FLOW)[number]);
  const stopped = order.status === "cancelled" || order.status === "returned";
  const canExchange =
    order.status === "delivered" &&
    !order.exchangeRequestedAt &&
    withinExchangeWindow(order.deliveredAt, exchangeDays);

  return (
    <div className="space-y-6">
      {flash === "sent" && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">✓ {t("وصلنا طلب التبديل، رح نتواصل معك.", "We received your exchange request and will contact you.")}</p>}
      {flash === "denied" && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("ما بنقدر نسجّل طلب تبديل لهالطلب.", "An exchange can't be requested for this order.")}</p>}

      <div className="rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">
            {t("طلب رقم", "Order")} #{order.orderNumber}
          </h2>
          <span className="text-sm text-neutral-500">{formatDate(order.createdAt, locale)}</span>
        </div>
        {stopped ? (
          <p className="mt-4 rounded-lg bg-neutral-100 p-3 text-center font-medium">{t(...STATUS_LABELS[order.status])}</p>
        ) : (
          <ol className="mt-5 grid grid-cols-5 gap-1 text-center text-[11px] sm:text-xs">
            {FLOW.map((st, i) => (
              <li key={st} className="space-y-1.5">
                <div className={`h-1.5 rounded-full ${i <= idx ? "bg-primary" : "bg-neutral-200"}`} />
                <span className={i <= idx ? "font-semibold text-primary" : "text-neutral-400"}>{t(...STATUS_LABELS[st])}</span>
              </li>
            ))}
          </ol>
        )}
        {order.shipmentTrackingNumber && (
          <p className="mt-3 text-sm">
            {t("رقم التتبع", "Tracking number")}: <b dir="ltr">{order.shipmentTrackingNumber}</b>
          </p>
        )}
        {order.exchangeRequestedAt && <p className="mt-3 text-sm text-amber-700">🔁 {t("طلب تبديل قيد المعالجة", "Exchange request in progress")}</p>}
      </div>

      <div className="rounded-2xl border p-5">
        <ul className="divide-y">
          {order.items.map((it) => (
            <li key={it.id} className="flex justify-between gap-3 py-3 text-sm">
              <span>
                {byLocale(locale, it.productNameAr, it.productNameEn)}
                <span className="block text-xs text-neutral-500">
                  {byLocale(locale, it.variantLabelAr, it.variantLabelEn)} × {it.quantity}
                </span>
              </span>
              <span className="text-end">
                {formatPrice(it.lineTotal, currency, locale)}
                {it.originalUnitPrice && Number(it.originalUnitPrice) > Number(it.unitPrice) && (
                  <span className="block text-xs text-neutral-400 line-through">{formatPrice(Number(it.originalUnitPrice) * it.quantity, currency, locale)}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 border-t pt-3 text-sm">
          <div className="flex justify-between">
            <dt>{t("المجموع", "Subtotal")}</dt>
            <dd>{formatPrice(order.subtotal, currency, locale)}</dd>
          </div>
          {Number(order.discount) > 0 && (
            <div className="flex justify-between text-green-700">
              <dt>{t("الخصم", "Discount")}</dt>
              <dd>-{formatPrice(order.discount, currency, locale)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>{t("التوصيل", "Delivery")}</dt>
            <dd>{Number(order.shippingFee) === 0 ? t("مجاني", "Free") : formatPrice(order.shippingFee, currency, locale)}</dd>
          </div>
          <div className="flex justify-between text-base font-bold">
            <dt>{t("الإجمالي (الدفع عند الاستلام)", "Total (cash on delivery)")}</dt>
            <dd>{formatPrice(order.total, currency, locale)}</dd>
          </div>
        </dl>
      </div>

      <div className="rounded-2xl border p-5 text-sm">
        <p className="mb-1 font-semibold">{t("التوصيل إلى", "Deliver to")}</p>
        <p>{order.customerName}</p>
        <p dir="ltr" className="text-start">
          {order.phone}
        </p>
        <p>
          {[order.zone ? byLocale(locale, order.zone.nameAr, order.zone.nameEn) : "", cityArea(order)].filter(Boolean).join(" — ")}
        </p>
        <p>{order.address}</p>
      </div>

      {canExchange && exchangeForm}
    </div>
  );
}
