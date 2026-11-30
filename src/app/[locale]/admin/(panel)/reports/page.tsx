import { and, gte, lte, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { SOURCE_LABELS, STATUS_LABELS } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { formatPrice } from "@/lib/utils";
import { Card, PageHeader, Stat, Table, Td } from "@/components/ui";

function startOfMonth() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

export default async function ReportsPage({ params, searchParams }: PageProps<"/[locale]/admin/reports">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const s = await getSettings();
  const cur = s.currencyCode;
  const money = (v: string | number) => formatPrice(v, cur, locale);

  const fromStr = /^\d{4}-\d{2}-\d{2}$/.test(String(sp.from)) ? String(sp.from) : startOfMonth();
  const toStr = /^\d{4}-\d{2}-\d{2}$/.test(String(sp.to)) ? String(sp.to) : new Date().toISOString().slice(0, 10);
  const from = new Date(`${fromStr}T00:00:00`);
  const to = new Date(`${toStr}T23:59:59`);

  const o = schema.orders;
  const oi = schema.orderItems;
  const inRange = and(gte(o.createdAt, from), lte(o.createdAt, to));
  const valid = sql`${o.status} not in ('cancelled','returned')`;

  const [[totals], [items], bySource, byStatus, daily, topProducts, topOptions, byZone] = await Promise.all([
    db
      .select({
        orders: sql<number>`count(*)::int`,
        revenue: sql<string>`coalesce(sum(${o.total}),0)`,
        discount: sql<string>`coalesce(sum(${o.discount}),0)`,
        couponDiscount: sql<string>`coalesce(sum(${o.couponDiscount}),0)`,
        shipping: sql<string>`coalesce(sum(${o.shippingFee}),0)`,
        subtotal: sql<string>`coalesce(sum(${o.subtotal}),0)`,
      })
      .from(o)
      .where(and(inRange, valid)),
    db
      .select({
        units: sql<number>`coalesce(sum(${oi.quantity}),0)::int`,
        cost: sql<string>`coalesce(sum(coalesce(${oi.unitCost},0) * ${oi.quantity}),0)`,
        missingCost: sql<number>`count(*) filter (where ${oi.unitCost} is null)::int`,
        // Automatic sales: regular price minus charged price (old rows have no original price → 0).
        saleDiscount: sql<string>`coalesce(sum(greatest(0, coalesce(${oi.originalUnitPrice}, ${oi.unitPrice}) - ${oi.unitPrice}) * ${oi.quantity}),0)`,
      })
      .from(oi)
      .innerJoin(o, sql`${o.id} = ${oi.orderId}`)
      .where(and(inRange, valid)),
    db.select({ source: o.source, n: sql<number>`count(*)::int`, revenue: sql<string>`coalesce(sum(${o.total}),0)` }).from(o).where(and(inRange, valid)).groupBy(o.source),
    db.select({ status: o.status, n: sql<number>`count(*)::int` }).from(o).where(inRange).groupBy(o.status),
    db
      .select({
        day: sql<string>`to_char(${o.createdAt} at time zone 'Asia/Hebron', 'YYYY-MM-DD')`,
        revenue: sql<string>`coalesce(sum(${o.total}),0)`,
        n: sql<number>`count(*)::int`,
      })
      .from(o)
      .where(and(inRange, valid))
      .groupBy(sql`1`)
      .orderBy(sql`1`),
    db
      .select({
        name: locale === "ar" ? oi.productNameAr : oi.productNameEn,
        units: sql<number>`sum(${oi.quantity})::int`,
        revenue: sql<string>`sum(${oi.lineTotal})`,
      })
      .from(oi)
      .innerJoin(o, sql`${o.id} = ${oi.orderId}`)
      .where(and(inRange, valid))
      .groupBy(locale === "ar" ? oi.productNameAr : oi.productNameEn)
      .orderBy(sql`2 desc`)
      .limit(15),
    db
      .select({
        attr: locale === "ar" ? schema.attributes.nameAr : schema.attributes.nameEn,
        value: locale === "ar" ? schema.attributeValues.valueAr : schema.attributeValues.valueEn,
        units: sql<number>`sum(${oi.quantity})::int`,
      })
      .from(oi)
      .innerJoin(o, sql`${o.id} = ${oi.orderId}`)
      .innerJoin(schema.variantAttributeValues, sql`${schema.variantAttributeValues.variantId} = ${oi.variantId}`)
      .innerJoin(schema.attributeValues, sql`${schema.attributeValues.id} = ${schema.variantAttributeValues.attributeValueId}`)
      .innerJoin(schema.attributes, sql`${schema.attributes.id} = ${schema.attributeValues.attributeId}`)
      .where(and(inRange, valid))
      .groupBy(sql`1`, sql`2`)
      .orderBy(sql`3 desc`),
    db
      .select({
        zone: locale === "ar" ? schema.shippingZones.nameAr : schema.shippingZones.nameEn,
        n: sql<number>`count(*)::int`,
      })
      .from(o)
      .leftJoin(schema.shippingZones, sql`${schema.shippingZones.id} = ${o.shippingZoneId}`)
      .where(and(inRange, valid))
      .groupBy(sql`1`)
      .orderBy(sql`2 desc`),
  ]);

  const goods = Number(totals.subtotal) - Number(totals.discount);
  const profit = goods - Number(items.cost);
  const allInRange = byStatus.reduce((n, r) => n + r.n, 0);
  const refused = byStatus.find((r) => r.status === "returned")?.n ?? 0;
  const maxDay = Math.max(1, ...daily.map((d) => Number(d.revenue)));
  const optionGroups = new Map<string, { value: string; units: number }[]>();
  for (const r of topOptions) optionGroups.set(r.attr, [...(optionGroups.get(r.attr) ?? []), { value: r.value, units: r.units }]);


  // Size assistant: orders where it was used vs the rest, and how many of each were exchanged.
  // (Exchange orders themselves are not counted; "exchanged" = an exchange was requested or made.)
  const [sa] = (
    await db.execute<{ assisted: number; assisted_x: number; other: number; other_x: number; items: number; followed: number }>(sql`
      select
        count(*) filter (where z.assisted)::int as assisted,
        count(*) filter (where z.assisted and z.exchanged)::int as assisted_x,
        count(*) filter (where not z.assisted)::int as other,
        count(*) filter (where not z.assisted and z.exchanged)::int as other_x,
        coalesce(sum(z.items), 0)::int as items,
        coalesce(sum(z.followed), 0)::int as followed
      from (
        select
          exists (select 1 from ${oi} i where i.order_id = oo.id and i.size_assistant_used) as assisted,
          (oo.exchange_requested_at is not null or exists (select 1 from ${o} x where x.exchange_of_order_id = oo.id)) as exchanged,
          (select count(*) from ${oi} i where i.order_id = oo.id and i.size_assistant_used) as items,
          (select count(*) from ${oi} i where i.order_id = oo.id and i.size_assistant_used
             and lower(i.size_recommended) = any (string_to_array(lower(coalesce(i.variant_label_en, '')), ' / '))) as followed
        from ${o} oo
        where oo.created_at >= ${from} and oo.created_at <= ${to}
          and oo.status not in ('cancelled', 'returned') and oo.exchange_of_order_id is null
      ) z`)
  ).rows;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title={t("التقارير", "Reports")} />
      <form className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          {t("من", "From")}
          <input type="date" name="from" defaultValue={fromStr} className="input" />
        </label>
        <label className="text-sm">
          {t("إلى", "To")}
          <input type="date" name="to" defaultValue={toStr} className="input" />
        </label>
        <button className="btn-secondary">{t("عرض", "Show")}</button>
        <a href={`/api/admin/export?type=orders&from=${fromStr}&to=${toStr}`} className="btn-secondary">
          {t("تصدير الطلبات CSV", "Export orders CSV")}
        </a>
        <a href="/api/admin/export?type=inventory" className="btn-secondary">
          {t("تصدير المخزن CSV", "Export stock CSV")}
        </a>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("المبيعات (مع التوصيل)", "Sales (incl. delivery)")} value={money(totals.revenue)} hint={`${totals.orders} ${t("طلب", "orders")}`} />
        <Stat label={t("صافي البضاعة", "Net goods")} value={money(goods)} hint={`${t("خصومات", "Discounts")}: ${money(totals.discount)}`} />
        <Stat
          label={t("الربح التقديري", "Estimated profit")}
          value={<span className={profit >= 0 ? "text-green-700" : "text-red-600"}>{money(profit)}</span>}
          hint={items.missingCost ? t(`${items.missingCost} صنف بدون تكلفة`, `${items.missingCost} items without cost`) : `${t("التكلفة", "Cost")}: ${money(items.cost)}`}
        />
        <Stat label={t("متوسط الطلب", "Avg. order")} value={money(totals.orders ? Number(totals.revenue) / totals.orders : 0)} hint={`${items.units} ${t("قطعة", "units")}`} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label={t("خصومات التخفيضات التلقائية", "Automatic sale discounts")} value={money(items.saleDiscount)} hint={t("الفرق عن السعر الأصلي", "Off the regular price")} />
        <Stat label={t("خصومات الكوبونات", "Coupon discounts")} value={money(totals.couponDiscount)} />
        <Stat
          label={t("خصومات أخرى", "Other discounts")}
          value={money(Math.max(0, Number(totals.discount) - Number(totals.couponDiscount)))}
          hint={t("خصم يدوي وقيمة التبديل", "Manual discount & exchange credit")}
        />
      </div>

      <Card title={t("المبيعات اليومية", "Daily sales")}>
        {daily.length === 0 ? (
          <p className="text-sm text-neutral-500">{t("ما في مبيعات بهالفترة", "No sales in this period")}</p>
        ) : (
          <div className="flex h-48 items-end gap-1 overflow-x-auto">
            {daily.map((d) => (
              <div key={d.day} className="group flex min-w-6 flex-1 flex-col items-center gap-1" title={`${d.day}: ${money(d.revenue)} (${d.n})`}>
                <div className="w-full rounded-t bg-primary/80 transition group-hover:bg-primary" style={{ height: `${(Number(d.revenue) / maxDay) * 160}px` }} />
                <span className="text-[10px] text-neutral-400">{d.day.slice(8)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("الأكثر مبيعاً", "Best sellers")}>
          <Table head={[t("المنتج", "Product"), t("قطع", "Units"), t("المبيعات", "Revenue")]}>
            {topProducts.map((p) => (
              <tr key={p.name}>
                <Td>{p.name}</Td>
                <Td>{p.units}</Td>
                <Td>{money(p.revenue)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
        <div className="space-y-6">
          {[...optionGroups.entries()].map(([attr, vals]) => (
            <Card key={attr} title={`${t("الأكثر مبيعاً حسب", "Best selling by")} ${attr}`}>
              <div className="flex flex-wrap gap-2">
                {vals.map((v) => (
                  <span key={v.value} className="rounded-full border px-3 py-1 text-sm">
                    {v.value} <b>{v.units}</b>
                  </span>
                ))}
              </div>
            </Card>
          ))}
          <Card title={t("حسب المصدر", "By source")}>
            <ul className="space-y-1 text-sm">
              {bySource.map((r) => (
                <li key={r.source} className="flex justify-between">
                  <span>{t(...SOURCE_LABELS[r.source])}</span>
                  <span>
                    {r.n} · {money(r.revenue)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={t("حسب المنطقة", "By zone")}>
            <ul className="space-y-1 text-sm">
              {byZone.map((r) => (
                <li key={r.zone ?? "-"} className="flex justify-between">
                  <span>{r.zone ?? "—"}</span>
                  <span>{r.n}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={t("مساعد المقاس", "Size assistant")}>
            <ul className="space-y-1 text-sm">
              <li className="flex justify-between gap-3">
                <span>{t("طلبات استخدمت المساعد", "Orders that used it")}</span>
                <span>
                  {sa.assisted} · {t("تبديل", "exchanged")} {sa.assisted_x} ({pct(sa.assisted_x, sa.assisted)})
                </span>
              </li>
              <li className="flex justify-between gap-3">
                <span>{t("باقي الطلبات", "Other orders")}</span>
                <span>
                  {sa.other} · {t("تبديل", "exchanged")} {sa.other_x} ({pct(sa.other_x, sa.other)})
                </span>
              </li>
              <li className="flex justify-between gap-3">
                <span>{t("قطع أخذوا المقاس المقترح", "Items bought in the suggested size")}</span>
                <span>
                  {sa.followed} / {sa.items}
                </span>
              </li>
            </ul>
          </Card>
          <Card title={t("حالات الطلبات بالفترة", "Order statuses in period")}>
            <ul className="space-y-1 text-sm">
              {byStatus.map((r) => (
                <li key={r.status} className="flex justify-between">
                  <span>{t(...STATUS_LABELS[r.status])}</span>
                  <span>{r.n}</span>
                </li>
              ))}
            </ul>
            {allInRange > 0 && (
              <p className="mt-2 text-xs text-neutral-500">
                {t("نسبة رفض الاستلام", "Refusal rate")}: {((refused / allInRange) * 100).toFixed(1)}%
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
