import { desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { requirePageUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { formatDate, formatPrice } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState, PageHeader, Pagination, Table, Td } from "@/components/ui";

const PER_PAGE = 50;

export default async function CustomersPage({ params, searchParams }: PageProps<"/[locale]/admin/customers">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();
  const q = String(sp.q ?? "").trim();
  const filter = String(sp.f ?? "");
  const page = Math.max(1, Number(sp.page) || 1);

  const c = schema.customers;
  const where: SQL[] = [];
  if (q) where.push(or(ilike(c.name, `%${q}%`), ilike(c.phone, `%${q.replace(/\D/g, "") || q}%`), ilike(c.email, `%${q}%`))!);
  if (filter === "blocked") where.push(eq(c.isBlocked, true));
  if (filter === "registered") where.push(sql`${c.passwordHash} is not null`);
  const cond = where.length ? sql.join(where, sql` and `) : undefined;

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        c,
        orders: sql<number>`(select count(*)::int from ${schema.orders} o where o.customer_id = ${qcol(c)})`,
        spent: sql<string>`(select coalesce(sum(total),0) from ${schema.orders} o where o.customer_id = ${qcol(c)} and o.status not in ('cancelled','returned'))`,
        last: sql<string | null>`(select max(created_at) from ${schema.orders} o where o.customer_id = ${qcol(c)})`,
      })
      .from(c)
      .where(cond)
      .orderBy(desc(c.createdAt))
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: sql<number>`count(*)::int` }).from(c).where(cond),
  ]);

  return (
    <div className="max-w-6xl">
      <PageHeader title={t("الزبائن", "Customers")} subtitle={`${total}`} actions={<a href="/api/admin/export?type=customers" className="btn-secondary">{t("تصدير CSV", "Export CSV")}</a>} />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder={t("الاسم، الهاتف أو الإيميل", "Name, phone or email")} className="input max-w-xs" />
        <select name="f" defaultValue={filter} className="input max-w-[180px]">
          <option value="">{t("الكل", "All")}</option>
          <option value="registered">{t("عندهم حساب", "Registered")}</option>
          <option value="blocked">{t("محظورين", "Blocked")}</option>
        </select>
        <button className="btn-secondary">{t("بحث", "Search")}</button>
      </form>
      {rows.length === 0 ? (
        <EmptyState>{t("ما في زبائن", "No customers")}</EmptyState>
      ) : (
        <Table head={[t("الزبون", "Customer"), t("الهاتف", "Phone"), t("الطلبات", "Orders"), t("المشتريات", "Spent"), t("آخر طلب", "Last order"), ""]}>
          {rows.map((r) => (
            <tr key={r.c.id} className="hover:bg-neutral-50">
              <Td>
                <Link href={`/admin/customers/${r.c.id}`} className="font-medium hover:underline">
                  {r.c.name}
                </Link>
                {r.c.passwordHash && <span className="ms-1 text-xs text-neutral-400">({t("حساب", "account")})</span>}
              </Td>
              <Td>
                <span dir="ltr">{r.c.phone}</span>
              </Td>
              <Td>{r.orders}</Td>
              <Td>{formatPrice(r.spent, s.currencyCode, locale)}</Td>
              <Td className="text-xs text-neutral-500">{r.last ? formatDate(r.last, locale, false) : "—"}</Td>
              <Td>{r.c.isBlocked && <Badge color="red">{t("محظور", "Blocked")}</Badge>}</Td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={page} pages={Math.ceil(total / PER_PAGE)} makeHref={(p) => `/admin/customers?q=${encodeURIComponent(q)}&f=${filter}&page=${p}`} t={t} />
    </div>
  );
}
