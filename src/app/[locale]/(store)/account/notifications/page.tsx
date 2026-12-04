import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { formatDate } from "@/lib/utils";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { Link } from "@/i18n/navigation";
import { AccountShell, requireCustomerPage } from "@/components/store/account-shell";
import { visibleNotifications } from "@/lib/customer-auth";
import { markNotificationsRead } from "../../actions";

/** <title> (same words as the page / account menu); account pages aren't indexed. */
export async function generateMetadata({ params }: PageProps<"/[locale]/account/notifications">): Promise<Metadata> {
  const { locale } = await params;
  return { title: tr(locale)("الإشعارات", "Notifications"), robots: { index: false } };
}

export default async function NotificationsPage({ params }: PageProps<"/[locale]/account/notifications">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = tr(locale);
  const customer = await requireCustomerPage(locale, "/account/notifications");
  const list = await db.query.customerNotifications.findMany({
    where: visibleNotifications(customer),
    orderBy: [desc(schema.customerNotifications.createdAt)],
    limit: 100,
  });
  const orderNumbers = new Map(
    (
      await db
        .select({ id: schema.orders.id, n: schema.orders.orderNumber })
        .from(schema.orders)
        .where(eq(schema.orders.accountCustomerId, customer.id))
    ).map((o) => [o.id, o.n]),
  );
  const unread = list.some((n) => !n.readAt);

  return (
    <AccountShell locale={locale} active="notifications" customer={customer}>
      {unread && (
        <form action={markNotificationsRead} className="mb-4">
          <input type="hidden" name="locale" value={locale} />
          <button className="text-sm text-primary underline">{t("تعليم الكل كمقروء", "Mark all as read")}</button>
        </form>
      )}
      {list.length === 0 ? (
        <p className="text-sm text-neutral-500">{t("ما في إشعارات", "No notifications")}</p>
      ) : (
        <ul className="space-y-2">
          {list.map((n) => {
            const num = n.orderId ? orderNumbers.get(n.orderId) : undefined;
            const body = (
              <div className={`rounded-2xl border p-4 text-sm ${n.readAt ? "" : "border-primary/40 bg-primary/5"}`}>
                <p className="font-medium">{pick(n, "title", locale)}</p>
                {pick(n, "body", locale) && <p className="text-neutral-600">{pick(n, "body", locale)}</p>}
                <p className="mt-1 text-xs text-neutral-400">{formatDate(n.createdAt, locale)}</p>
              </div>
            );
            return <li key={n.id}>{num ? <Link href={`/account/orders/${num}`}>{body}</Link> : body}</li>;
          })}
        </ul>
      )}
    </AccountShell>
  );
}
