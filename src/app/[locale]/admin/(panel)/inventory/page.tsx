import { and, asc, eq, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { hasRole, requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { getSettings } from "@/lib/settings";
import { formatPrice } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState, PageHeader, Pagination, Stat, Table, Td } from "@/components/ui";

const PER_PAGE = 50;

export default async function InventoryPage({ params, searchParams }: PageProps<"/[locale]/admin/inventory">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const user = await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();
  const canSeeCost = hasRole(user, "admin");

  const q = String(sp.q ?? "").trim();
  const filter = String(sp.filter ?? "");
  const category = Number(sp.category) || null;
  const page = Math.max(1, Number(sp.page) || 1);

  const v = schema.productVariants;
  const p = schema.products;
  const where: SQL[] = [eq(v.isActive, true)];
  if (q) where.push(or(ilike(p.nameAr, `%${q}%`), ilike(p.nameEn, `%${q}%`), ilike(v.sku, `%${q}%`))!);
  if (filter === "out") where.push(eq(v.stockQuantity, 0));
  if (filter === "low") where.push(and(lte(v.stockQuantity, s.lowStockThreshold), sql`${v.stockQuantity} > 0`)!);
  if (category) where.push(eq(p.categoryId, category));
  const cond = and(...where);

  const label = sql<string>`(select string_agg(${locale === "ar" ? sql`av.value_ar` : sql`av.value_en`}, ' / ' order by a.sort_order)
      from ${schema.variantAttributeValues} vav
      join ${schema.attributeValues} av on av.id = vav.attribute_value_id
      join ${schema.attributes} a on a.id = av.attribute_id
      where vav.variant_id = ${qcol(v)})`;

  const [rows, [{ total }], [totals], categories] = await Promise.all([
    db
      .select({ v, p, label })
      .from(v)
      .innerJoin(p, eq(p.id, v.productId))
      .where(cond)
      .orderBy(asc(v.stockQuantity), asc(p.nameEn), asc(v.id))
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: sql<number>`count(*)::int` }).from(v).innerJoin(p, eq(p.id, v.productId)).where(cond),
    db
      .select({
        units: sql<number>`coalesce(sum(${v.stockQuantity}),0)::int`,
        cost: sql<string>`coalesce(sum(${v.stockQuantity} * coalesce(${v.costPrice}, ${p.costPrice}, 0)),0)`,
        retail: sql<string>`coalesce(sum(${v.stockQuantity} * coalesce(${v.price}, ${p.price})),0)`,
        out: sql<number>`count(*) filter (where ${v.stockQuantity} = 0)::int`,
        low: sql<number>`count(*) filter (where ${v.stockQuantity} > 0 and ${v.stockQuantity} <= ${s.lowStockThreshold})::int`,
      })
      .from(v)
      .innerJoin(p, eq(p.id, v.productId))
      .where(and(eq(v.isActive, true), sql`${p.status} <> 'archived'`)),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
  ]);

  const qs = (pg: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (filter) u.set("filter", filter);
    if (category) u.set("category", String(category));
    u.set("page", String(pg));
    return `/admin/inventory?${u}`;
  };

  return (
    <div className="max-w-6xl">
      <PageHeader title={t("المخزن", "Inventory")} actions={<Link href="/admin/purchases/new" className="btn-primary">{t("+ استلام بضاعة", "+ Receive goods")}</Link>} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("عدد القطع", "Units in stock")} value={totals.units} />
        <Stat label={t("خلصانة", "Out of stock")} value={<Link href="/admin/inventory?filter=out" className="text-red-600">{totals.out}</Link>} />
        <Stat label={t("قربت تخلص", "Low stock")} value={<Link href="/admin/inventory?filter=low" className="text-amber-600">{totals.low}</Link>} />
        {canSeeCost && (
          <Stat
            label={t("قيمة المخزون (تكلفة)", "Stock value (cost)")}
            value={formatPrice(totals.cost, s.currencyCode, locale)}
            hint={`${t("بسعر البيع", "At retail")}: ${formatPrice(totals.retail, s.currencyCode, locale)}`}
          />
        )}
      </div>

      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder={t("بحث بالاسم أو SKU", "Search name or SKU")} className="input max-w-xs" />
        <select name="filter" defaultValue={filter} className="input max-w-[180px]">
          <option value="">{t("الكل", "All")}</option>
          <option value="low">{t("قربت تخلص", "Low stock")}</option>
          <option value="out">{t("خلصانة", "Out of stock")}</option>
        </select>
        <select name="category" defaultValue={category ?? ""} className="input max-w-[200px]">
          <option value="">{t("كل التصنيفات", "All categories")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {pick(c, "name", locale)}
            </option>
          ))}
        </select>
        <button className="btn-secondary">{t("عرض", "Filter")}</button>
      </form>

      {rows.length === 0 ? (
        <EmptyState>{t("ما في نتائج", "Nothing found")}</EmptyState>
      ) : (
        <Table head={[t("المنتج", "Product"), t("المتغير", "Variant"), "SKU", t("الكمية", "Stock"), ""]}>
          {rows.map((r) => (
            <tr key={r.v.id} className="hover:bg-neutral-50">
              <Td className="font-medium">{pick(r.p, "name", locale)}</Td>
              <Td>{r.label}</Td>
              <Td>
                <span dir="ltr" className="text-xs text-neutral-500">
                  {r.v.sku}
                </span>
              </Td>
              <Td>
                {r.v.stockQuantity === 0 ? (
                  <Badge color="red">0</Badge>
                ) : r.v.stockQuantity <= s.lowStockThreshold ? (
                  <Badge color="amber">{r.v.stockQuantity}</Badge>
                ) : (
                  <span className="font-medium">{r.v.stockQuantity}</span>
                )}
              </Td>
              <Td>
                <Link href={`/admin/inventory/${r.v.id}`} className="link text-sm">
                  {t("تعديل / السجل", "Adjust / history")}
                </Link>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={page} pages={Math.ceil(total / PER_PAGE)} makeHref={qs} t={t} />
    </div>
  );
}
