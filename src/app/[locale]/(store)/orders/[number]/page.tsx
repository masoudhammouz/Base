import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { orderToken } from "@/lib/orders";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { waLink } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { OrderDetails } from "@/components/store/order-details";
import { ExchangeForm } from "@/components/store/exchange-form";

/** The order, if this visitor may see it (order link token, or the signed-in owner). Cached per request. */
const findVisibleOrder = cache(async (number: string, token: string) => {
  const order = await db.query.orders.findFirst({ where: eq(schema.orders.orderNumber, Number(number) || 0) });
  if (!order) return null;
  const customer = await getCurrentCustomer();
  const allowed = token === orderToken(order.id) || (customer && order.accountCustomerId === customer.id);
  return allowed ? order : null;
});

export async function generateMetadata({ params, searchParams }: PageProps<"/[locale]/orders/[number]">): Promise<Metadata> {
  const [{ number }, sp] = await Promise.all([params, searchParams]);
  return (await findVisibleOrder(number, String(sp.t ?? ""))) ? { robots: { index: false } } : NOT_FOUND_METADATA;
}

export default async function OrderPage({ params, searchParams }: PageProps<"/[locale]/orders/[number]">) {
  const { locale, number } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = tr(locale);

  const token = String(sp.t ?? "");
  const order = await findVisibleOrder(number, token);
  if (!order) notFound();

  const s = await getSettings();
  const isNew = sp.new === "1";

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      {isNew && (
        <div className="mb-6 space-y-3 rounded-2xl bg-green-50 p-6 text-center">
          <p className="text-4xl">✅</p>
          <h1 className="text-2xl font-bold text-green-800">{t("تم استلام طلبك!", "Order received!")}</h1>
          <p className="text-green-900">
            {t(`شكراً ${order.customerName}. رح نتواصل معك على ${order.phone} لتأكيد الطلب.`, `Thanks ${order.customerName}. We'll call ${order.phone} to confirm.`, `תודה ${order.customerName}! נתקשר אליכם ל־${order.phone} כדי לאשר את ההזמנה.`)}
          </p>
          <p className="text-sm text-green-900">{t("احفظ رابط هالصفحة لتتابع طلبك.", "Bookmark this page to follow your order.")}</p>
          {s.whatsapp && (
            <a
              href={waLink(s.whatsapp, t(`مرحبا، بخصوص طلبي رقم #${order.orderNumber}`, `Hi, about my order #${order.orderNumber}`, `היי, לגבי ההזמנה שלי #${order.orderNumber}`))}
              target="_blank"
              rel="noopener"
              className="inline-block rounded-lg bg-[#25D366] px-5 py-2.5 font-bold text-white"
            >
              💬 {t("تواصل معنا على واتساب", "Chat with us on WhatsApp")}
            </a>
          )}
        </div>
      )}
      <OrderDetails
        orderId={order.id}
        locale={locale}
        currency={s.currencyCode}
        exchangeDays={s.exchangeDays}
        flash={String(sp.exchange ?? "")}
        exchangeForm={<ExchangeForm orderNumber={order.orderNumber} locale={locale} token={token || undefined} />}
      />
      <div className="mt-8 text-center">
        <Link href="/shop" className="btn-secondary">
          {t("كمّل التسوق", "Continue shopping")}
        </Link>
      </div>
    </div>
  );
}
