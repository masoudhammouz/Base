import { and, desc, eq, gte, ilike, isNotNull, lte, or, sql, type SQL } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { SOURCE_LABELS, STATUS_COLORS, STATUS_LABELS, TRANSITIONS, type OrderStatus } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { formatDate, formatPrice } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState, LinkButton, PageHeader, Pagination, Table, Td } from "@/components/ui";
import { BostaRefreshAllButton } from "../bosta/order-card";
import { bostaEnabled } from "@/lib/bosta/client";
import { BulkOrders, SelectAllOrders, SelectOrder } from "./bulk-select";

const PER_PAGE = 40;
// Bulk status change (server action on this page) may wait on Bosta for each order.
export const maxDuration = 60;

export default async function OrdersPage({ params, searchParams }: PageProps<"/[locale]/admin/orders">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();

  const status = schema.orderStatus.enumValues.includes(String(sp.status) as OrderStatus) ? (String(sp.status) as OrderStatus) : null;
  const q = String(sp.q ?? "").trim();
  const source = String(sp.source ?? "");
  const special = String(sp.f ?? "");
  const from = sp.from ? new Date(String(sp.from)) : null;
  const to = sp.to ? new Date(`${sp.to}T23:59:59`) : null;
  const page = Math.max(1, Number(sp.page) || 1);

  const o = schema.orders;
  const where: SQL[] = [];
  if (status) where.push(eq(o.status, status));
  if (q) {
    const digits = q.replace(/\D/g, "");
    where.push(
      or(
        ilike(o.customerName, `%${q}%`),
        digits ? ilike(o.phone, `%${digits.slice(-9)}%`) : undefined,
        /^\d+$/.test(q) ? eq(o.orderNumber, Number(q)) : undefined,
      )!,
    );
  }
  if (["website", "instagram", "whatsapp", "other"].includes(source)) where.push(eq(o.source, source as "website"));
  if (special === "exchange") where.push(isNotNull(o.exchangeRequestedAt));
  if (special === "cod") where.push(and(eq(o.status, "delivered"), sql`${o.codCollectedAt} is null`)!);
  if (from && !Number.isNaN(from.getTime())) where.push(gte(o.createdAt, from));
  if (to && !Number.isNaN(to.getTime())) where.push(lte(o.createdAt, to));
  const cond = where.length ? and(...where) : undefined;

  const [rows, [{ total }], counts] = await Promise.all([
    db
      .select({ o, zoneAr: schema.shippingZones.nameAr, zoneEn: schema.shippingZones.nameEn, blocked: schema.customers.isBlocked })
      .from(o)
      .leftJoin(schema.shippingZones, eq(schema.shippingZones.id, o.shippingZoneId))
      .leftJoin(schema.customers, eq(schema.customers.id, o.customerId))
      .where(cond)
      .orderBy(desc(o.createdAt))
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: sql<number>`count(*)::int` }).from(o).where(cond),
    db.select({ status: o.status, n: sql<number>`count(*)::int` }).from(o).groupBy(o.status),
  ]);
  const count = (st: string) => counts.find((c) => c.status === st)?.n ?? 0;
  const bosta = bostaEnabled();

  const href = (patch: Record<string, string | null>) => {
    const u = new URLSearchParams();
    const cur: Record<string, string> = { status: status ?? "", q, source, f: special, from: String(sp.from ?? ""), to: String(sp.to ?? "") };
    for (const [k, v] of Object.entries({ ...cur, ...patch })) if (v) u.set(k, v);
    return `/admin/orders?${u}`;
  };

  return (
    <div className="max-w-7xl">
      <PageHeader title={t("الطلبات", "Orders")} actions={<><BostaRefreshAllButton locale={locale} /><LinkButton href="/admin/orders/new">{t("+ طلب يدوي", "+ Manual order")}</LinkButton></>} />

      <div className="mb-4 flex gap-1 overflow-x-auto pb-1">
        <Link href={href({ status: null, page: null })} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${!status ? "bg-primary text-white" : "bg-white border"}`}>
          {t("الكل", "All")}
        </Link>
        {schema.orderStatus.enumValues.map((st) => (
          <Link key={st} href={href({ status: st, page: null })} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${status === st ? "bg-primary text-white" : "border bg-white"}`}>
            {t(...STATUS_LABELS[st])} <span className="opacity-60">{count(st)}</span>
          </Link>
        ))}
      </div>

      <form className="mb-4 flex flex-wrap gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        <input name="q" defaultValue={q} placeholder={t("رقم الطلب، الهاتف أو الاسم", "Order #, phone or name")} className="input max-w-xs" />
        <select name="source" defaultValue={source} className="input max-w-[150px]">
          <option value="">{t("كل المصادر", "All sources")}</option>
          {Object.entries(SOURCE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {t(...v)}
            </option>
          ))}
        </select>
        <select name="f" defaultValue={special} className="input max-w-[200px]">
          <option value="">—</option>
          <option value="exchange">{t("طلبات تبديل", "Exchange requests")}</option>
          <option value="cod">{t("تحصيل معلّق", "Uncollected COD")}</option>
        </select>
        <input type="date" name="from" defaultValue={String(sp.from ?? "")} className="input max-w-[160px]" aria-label="from" />
        <input type="date" name="to" defaultValue={String(sp.to ?? "")} className="input max-w-[160px]" aria-label="to" />
        <button className="btn-secondary">{t("بحث", "Search")}</button>
        <a href={`/api/admin/export?type=orders`} className="btn-secondary">
          {t("تصدير CSV", "Export CSV")}
        </a>
      </form>

      {rows.length === 0 ? (
        <EmptyState>{t("ما في طلبات", "No orders")}</EmptyState>
      ) : (
        <BulkOrders
          rows={rows.map(({ o: r }) => ({ id: r.id, orderNumber: r.orderNumber, status: r.status }))}
          statuses={schema.orderStatus.enumValues}
          labels={STATUS_LABELS}
          transitions={TRANSITIONS}
          bosta={bosta}
        >
        <Table head={[<SelectAllOrders key="all" />, "#", t("التاريخ", "Date"), t("الزبون", "Customer"), t("المنطقة", "Zone"), t("المصدر", "Source"), t("الإجمالي", "Total"), t("الحالة", "Status")]}>
          {rows.map(({ o: r, zoneAr, zoneEn, blocked }) => (
            <tr key={r.id} className="hover:bg-neutral-50">
              <Td className="w-10 pe-0">
                <SelectOrder id={r.id} orderNumber={r.orderNumber} />
              </Td>
              <Td>
                <Link href={`/admin/orders/${r.id}`} className="font-semibold text-primary hover:underline">
                  #{r.orderNumber}
                </Link>
              </Td>
              <Td className="whitespace-nowrap text-xs text-neutral-500">{formatDate(r.createdAt, locale)}</Td>
              <Td>
                <span className="font-medium">{r.customerName}</span>
                {blocked && (
                  <span className="ms-1">
                    <Badge color="red">{t("محظور", "Blocked")}</Badge>
                  </span>
                )}
                <span className="block text-xs text-neutral-500" dir="ltr">
                  {r.phone}
                </span>
              </Td>
              <Td className="text-sm">{locale === "ar" ? zoneAr : zoneEn}</Td>
              <Td className="text-xs">{t(...(SOURCE_LABELS[r.source]))}</Td>
              <Td className="font-medium">{formatPrice(r.total, s.currencyCode, locale)}</Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  <Badge color={STATUS_COLORS[r.status]}>{t(...STATUS_LABELS[r.status])}</Badge>
                  {bosta && r.status === "confirmed" && r.bostaError && !r.bostaOrderId && <Badge color="red">⚠ {t("بوسطة", "Bosta")}</Badge>}
                  {r.exchangeRequestedAt && <Badge color="amber">🔁</Badge>}
                  {r.status === "delivered" && !r.codCollectedAt && <Badge color="gray">💵 {t("لم يُحصّل", "Not collected")}</Badge>}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
        </BulkOrders>
      )}
      <Pagination page={page} pages={Math.ceil(total / PER_PAGE)} makeHref={(p) => href({ page: String(p) })} t={t} />
    </div>
  );
}
