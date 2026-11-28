import { and, desc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { hasRole, requirePageUser } from "@/lib/auth";
import { STATUS_COLORS, STATUS_LABELS } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { tr } from "@/lib/t";
import { formatDate, formatPrice } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { Badge, Card, Stat, Table, Td } from "@/components/ui";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  return { title: tr(locale)("لوحة التحكم", "Dashboard") };
}

export default async function DashboardPage({ params }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();
  const money = (v: string | number) => formatPrice(v, s.currencyCode, locale);

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const o = schema.orders;
  const valid = sql`${o.status} not in ('cancelled','returned')`;

  const [[todayStats], [monthStats], [pending], [cod], [exchanges], lowStock, recent, [products]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${o.total}),0)` }).from(o).where(and(gte(o.createdAt, today), valid)),
    db.select({ n: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${o.total}),0)` }).from(o).where(and(gte(o.createdAt, month), lte(o.createdAt, now), valid)),
    db.select({ n: sql<number>`count(*)::int` }).from(o).where(eq(o.status, "pending")),
    db.select({ n: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${o.total}),0)` }).from(o).where(and(eq(o.status, "delivered"), isNull(o.codCollectedAt))),
    db.select({ n: sql<number>`count(*)::int` }).from(o).where(isNotNull(o.exchangeRequestedAt)),
    db
      .select({
        id: schema.productVariants.id,
        stock: schema.productVariants.stockQuantity,
        nameAr: schema.products.nameAr,
        nameEn: schema.products.nameEn,
        label: sql<string>`(select string_agg(${locale === "ar" ? sql`av.value_ar` : sql`av.value_en`}, ' / ' order by a.sort_order) from ${schema.variantAttributeValues} vav join ${schema.attributeValues} av on av.id = vav.attribute_value_id join ${schema.attributes} a on a.id = av.attribute_id where vav.variant_id = ${qcol(schema.productVariants)})`,
      })
      .from(schema.productVariants)
      .innerJoin(schema.products, eq(schema.products.id, schema.productVariants.productId))
      .where(and(eq(schema.productVariants.isActive, true), eq(schema.products.status, "active"), lte(schema.productVariants.stockQuantity, s.lowStockThreshold)))
      .orderBy(schema.productVariants.stockQuantity)
      .limit(10),
    db.select().from(o).orderBy(desc(o.createdAt)).limit(8),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.products),
  ]);

  return (
    <div className="max-w-6xl space-y-6">
      <h1 className="text-2xl font-bold">{t(`أهلاً ${user.name} 👋`, `Hi ${user.name} 👋`)}</h1>

      {products.n === 0 && (
        <Card title={t("ابدأ من هون", "Get started")}>
          <ol className="list-inside list-decimal space-y-2 text-sm">
            <li>
              <Link href="/admin/settings" className="link">
                {t("عدّل إعدادات المتجر (الاسم، اللوجو، الألوان، التواصل)", "Set up store settings (name, logo, colors, contacts)")}
              </Link>
            </li>
            <li>
              <Link href="/admin/categories/new" className="link">
                {t("أضف التصنيفات مع جدول المقاسات", "Add categories with size charts")}
              </Link>
            </li>
            <li>
              <Link href="/admin/products/new" className="link">
                {t("أضف أول منتج مع مقاساته وألوانه وصوره", "Add your first product with sizes, colors and images")}
              </Link>
            </li>
            <li>
              <Link href="/admin/banners/new" className="link">
                {t("حط بنر للصفحة الرئيسية", "Add a home page banner")}
              </Link>
            </li>
          </ol>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("طلبات اليوم", "Today's orders")} value={todayStats.n} hint={money(todayStats.total)} />
        <Stat label={t("بانتظار التأكيد", "Awaiting confirmation")} value={<Link href="/admin/orders?status=pending" className="text-amber-600">{pending.n}</Link>} />
        {hasRole(user, "admin") ? (
          <Stat label={t("مبيعات الشهر", "This month")} value={money(monthStats.total)} hint={`${monthStats.n} ${t("طلب", "orders")}`} />
        ) : (
          <Stat label={t("طلبات الشهر", "Orders this month")} value={monthStats.n} />
        )}
        <Stat label={t("تحصيل معلّق عند التوصيل", "COD not yet collected")} value={<Link href="/admin/orders?f=cod">{money(cod.total)}</Link>} hint={`${cod.n} ${t("طلب", "orders")}`} />
      </div>

      {exchanges.n > 0 && (
        <Link href="/admin/orders?f=exchange" className="block rounded-xl bg-amber-50 p-4 text-sm font-medium text-amber-900">
          🔁 {t(`في ${exchanges.n} طلب تبديل بانتظارك`, `${exchanges.n} exchange request(s) waiting`)}
        </Link>
      )}

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">{t("آخر الطلبات", "Latest orders")}</h2>
            <Link href="/admin/orders" className="text-sm text-neutral-500">
              {t("الكل", "All")}
            </Link>
          </div>
          <Table head={["#", t("الزبون", "Customer"), t("الإجمالي", "Total"), t("الحالة", "Status")]}>
            {recent.map((r) => (
              <tr key={r.id}>
                <Td>
                  <Link href={`/admin/orders/${r.id}`} className="link">
                    #{r.orderNumber}
                  </Link>
                  <span className="block text-[11px] text-neutral-400">{formatDate(r.createdAt, locale)}</span>
                </Td>
                <Td>{r.customerName}</Td>
                <Td>{money(r.total)}</Td>
                <Td>
                  <Badge color={STATUS_COLORS[r.status]}>{t(...STATUS_LABELS[r.status])}</Badge>
                </Td>
              </tr>
            ))}
          </Table>
        </div>
        <Card title={t("قربت تخلص", "Low stock")}>
          {lowStock.length === 0 ? (
            <p className="text-sm text-neutral-500">{t("كل شي تمام 👌", "All good 👌")}</p>
          ) : (
            <ul className="divide-y text-sm">
              {lowStock.map((v) => (
                <li key={v.id} className="flex items-center justify-between py-2">
                  <Link href={`/admin/inventory/${v.id}`} className="hover:underline">
                    {pick(v, "name", locale)} <span className="text-xs text-neutral-500">{v.label}</span>
                  </Link>
                  <Badge color={v.stock === 0 ? "red" : "amber"}>{v.stock}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
