import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { STATUS_LABELS } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { formatDate, formatPrice } from "@/lib/utils";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { AccountShell, requireCustomerPage } from "@/components/store/account-shell";

export const metadata: Metadata = { robots: { index: false } };

export default async function AccountPage({ params }: PageProps<"/[locale]/account">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = tr(locale);
  const customer = await requireCustomerPage(locale, "/account");
  const s = await getSettings();
  const orders = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.accountCustomerId, customer.id))
    .orderBy(desc(schema.orders.createdAt))
    .limit(100);

  return (
    <AccountShell locale={locale} active="orders" customer={customer}>
      {orders.length === 0 ? (
        <div className="py-12 text-center text-neutral-500">
          <p className="mb-4">{t("ما عندك طلبات لسا", "No orders yet")}</p>
          <Link href="/shop" className="btn-primary">
            {t("تسوّق الآن", "Start shopping")}
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/account/orders/${o.orderNumber}`} className="flex items-center justify-between gap-3 rounded-2xl border p-4 hover:bg-neutral-50">
                <div>
                  <p className="font-semibold">#{o.orderNumber}</p>
                  <p className="text-xs text-neutral-500">{formatDate(o.createdAt, locale)}</p>
                </div>
                <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs">{t(...STATUS_LABELS[o.status])}</span>
                <span className="font-bold">{formatPrice(o.total, s.currencyCode, locale)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}
