import { redirect } from "next/navigation";
import { and, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrentCustomer, visibleNotifications } from "@/lib/customer-auth";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { logoutCustomer } from "@/app/[locale]/(store)/actions";

export async function requireCustomerPage(locale: string, next: string) {
  const c = await getCurrentCustomer();
  if (!c) redirect(`/${locale}/account/login?next=${encodeURIComponent(`/${locale}${next}`)}`);
  return c;
}

export async function AccountShell({
  locale,
  active,
  customer,
  children,
}: {
  locale: string;
  active: "orders" | "addresses" | "notifications";
  customer: { id: number; name: string; linkedAt?: Date | null };
  children: React.ReactNode;
}) {
  const t = tr(locale);
  const [{ unread }] = await db
    .select({ unread: sql<number>`count(*)::int` })
    .from(schema.customerNotifications)
    .where(and(visibleNotifications(customer), isNull(schema.customerNotifications.readAt)));
  const links = [
    { key: "orders", href: "/account", label: t("طلباتي", "My orders") },
    { key: "notifications", href: "/account/notifications", label: t("الإشعارات", "Notifications"), badge: unread },
    { key: "addresses", href: "/account/addresses", label: t("عناويني", "My addresses") },
  ] as const;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {t("أهلاً", "Hi")} {customer.name.split(" ")[0]} 👋
        </h1>
        <form action={logoutCustomer}>
          <input type="hidden" name="locale" value={locale} />
          <button className="text-sm text-red-600 hover:underline">{t("تسجيل الخروج", "Log out")}</button>
        </form>
      </div>
      <nav className="mb-6 flex gap-2 overflow-x-auto border-b">
        {links.map((l) => (
          <Link
            key={l.key}
            href={l.href}
            className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm ${active === l.key ? "border-primary font-semibold text-primary" : "border-transparent text-neutral-600"}`}
          >
            {l.label}
            {"badge" in l && l.badge > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] text-white">{l.badge}</span>}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
