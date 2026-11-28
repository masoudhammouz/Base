import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { AccountShell, requireCustomerPage } from "@/components/store/account-shell";
import { OrderDetails } from "@/components/store/order-details";
import { ExchangeForm } from "@/components/store/exchange-form";

export default async function AccountOrderPage({ params, searchParams }: PageProps<"/[locale]/account/orders/[number]">) {
  const { locale, number } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = tr(locale);
  const customer = await requireCustomerPage(locale, `/account/orders/${number}`);
  const order = await db.query.orders.findFirst({
    where: and(eq(schema.orders.orderNumber, Number(number) || 0), eq(schema.orders.customerId, customer.id)),
  });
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
