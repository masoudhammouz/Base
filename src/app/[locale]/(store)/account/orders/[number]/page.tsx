import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { AccountShell, requireCustomerPage } from "@/components/store/account-shell";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { OrderDetails } from "@/components/store/order-details";
import { ExchangeForm } from "@/components/store/exchange-form";

/** The signed-in customer's order with this number, or null. Cached per request (metadata + page). */
const findOwnOrder = cache(async (number: string, customerId: number) =>
  (await db.query.orders.findFirst({
    where: and(eq(schema.orders.orderNumber, Number(number) || 0), eq(schema.orders.accountCustomerId, customerId)),
  })) ?? null,
);

export async function generateMetadata({ params }: PageProps<"/[locale]/account/orders/[number]">): Promise<Metadata> {
  const { number } = await params;
  const customer = await getCurrentCustomer();
  // Signed out: the page redirects to login, nothing to title.
  if (!customer) return { robots: { index: false } };
  return (await findOwnOrder(number, customer.id)) ? { robots: { index: false } } : NOT_FOUND_METADATA;
}

export default async function AccountOrderPage({ params, searchParams }: PageProps<"/[locale]/account/orders/[number]">) {
  const { locale, number } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = tr(locale);
  const customer = await requireCustomerPage(locale, `/account/orders/${number}`);
  const order = await findOwnOrder(number, customer.id);
  if (!order) notFound();
  const s = await getSettings();
  return (
    <AccountShell locale={locale} active="orders" customer={customer}>
      <Link href="/account" className="mb-4 inline-block text-sm text-neutral-600">
        {t("→ كل الطلبات", "← All orders")}
      </Link>
      <OrderDetails
        orderId={order.id}
        locale={locale}
        currency={s.currencyCode}
        exchangeDays={s.exchangeDays}
        flash={String(sp.exchange ?? "")}
        exchangeForm={<ExchangeForm orderNumber={order.orderNumber} locale={locale} />}
      />
    </AccountShell>
  );
}
