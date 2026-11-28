import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { formatPrice } from "@/lib/utils";
import { getSettings } from "@/lib/settings";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState, LinkButton, PageHeader, Pagination, Table, Td } from "@/components/ui";

const PER_PAGE = 30;

export default async function ProductsPage({ params, searchParams }: PageProps<"/[locale]/admin/products">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const s = await getSettings();

  const q = String(sp.q ?? "").trim();
  const category = Number(sp.category) || null;
  const status = ["draft", "active", "archived"].includes(String(sp.status)) ? (String(sp.status) as "draft") : null;
  const page = Math.max(1, Number(sp.page) || 1);

  const p = schema.products;
  const where: SQL[] = [];
  if (q) {
    where.push(
      or(
        ilike(p.nameAr, `%${q}%`),
        ilike(p.nameEn, `%${q}%`),
        sql`exists (select 1 from ${schema.productVariants} v where v.product_id = ${qcol(p)} and v.sku ilike ${`%${q}%`})`,
      )!,
    );
  }
  if (category) where.push(eq(p.categoryId, category));
  if (status) where.push(eq(p.status, status));
  const cond = where.length ? and(...where) : undefined;

  const [rows, [{ total }], categories] = await Promise.all([
    db
      .select({
        p,
        image: sql<string | null>`(select url from ${schema.productImages} i where i.product_id = ${qcol(p)} order by sort_order, id limit 1)`,
        stock: sql<number>`(select coalesce(sum(stock_quantity),0)::int from ${schema.productVariants} v where v.product_id = ${qcol(p)} and v.is_active)`,
        variants: sql<number>`(select count(*)::int from ${schema.productVariants} v where v.product_id = ${qcol(p)})`,
        categoryAr: schema.categories.nameAr,
        categoryEn: schema.categories.nameEn,
      })
      .from(p)
      .leftJoin(schema.categories, eq(schema.categories.id, p.categoryId))
      .where(cond)
      .orderBy(desc(p.createdAt))
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: sql<number>`count(*)::int` }).from(p).where(cond),
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
  ]);

  const statusBadge = (st: string) =>
    st === "active" ? <Badge color="green">{t("منشور", "Active")}</Badge> : st === "draft" ? <Badge color="amber">{t("مسودة", "Draft")}</Badge> : <Badge>{t("مؤرشف", "Archived")}</Badge>;

  const qs = (pg: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (category) u.set("category", String(category));
    if (status) u.set("status", status);
    u.set("page", String(pg));
    return `/admin/products?${u}`;
  };

  return (
    <div className="max-w-6xl">
      <PageHeader title={t("المنتجات", "Products")} subtitle={`${total}`} actions={<LinkButton href="/admin/products/new">{t("+ منتج جديد", "+ New product")}</LinkButton>} />

      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder={t("بحث بالاسم أو SKU", "Search name or SKU")} className="input max-w-xs" />
        <select name="category" defaultValue={category ?? ""} className="input max-w-[200px]">
          <option value="">{t("كل التصنيفات", "All categories")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {pick(c, "name", locale)}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status ?? ""} className="input max-w-[160px]">
          <option value="">{t("كل الحالات", "All statuses")}</option>
          <option value="active">{t("منشور", "Active")}</option>
          <option value="draft">{t("مسودة", "Draft")}</option>
          <option value="archived">{t("مؤرشف", "Archived")}</option>
        </select>
        <button className="btn-secondary">{t("بحث", "Search")}</button>
      </form>

      {rows.length === 0 ? (
        <EmptyState action={<LinkButton href="/admin/products/new">{t("أضف منتج", "Add a product")}</LinkButton>}>{t("ما في منتجات", "No products")}</EmptyState>
      ) : (
        <Table head={["", t("المنتج", "Product"), t("التصنيف", "Category"), t("السعر", "Price"), t("المخزون", "Stock"), t("الحالة", "Status")]}>
          {rows.map((r) => (
            <tr key={r.p.id} className="hover:bg-neutral-50">
              <Td className="w-16">
                {r.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img(r.image, 120)} alt="" className="h-14 w-12 rounded-lg object-cover" />
                ) : (
                  <div className="h-14 w-12 rounded-lg bg-neutral-100" />
                )}
              </Td>
              <Td>
                <Link href={`/admin/products/${r.p.id}`} className="font-medium hover:underline">
                  {pick(r.p, "name", locale)}
                </Link>
                <div className="text-xs text-neutral-400">
                  {r.variants} {t("متغير", "variants")}
                  {r.p.isFeatured && " · ★"}
                </div>
              </Td>
              <Td className="text-neutral-600">{locale === "ar" ? r.categoryAr : r.categoryEn}</Td>
              <Td>
                {formatPrice(r.p.price, s.currencyCode, locale)}
                {r.p.compareAtPrice && <span className="ms-1 text-xs text-neutral-400 line-through">{formatPrice(r.p.compareAtPrice, s.currencyCode, locale)}</span>}
              </Td>
              <Td>{r.stock === 0 ? <Badge color="red">0</Badge> : r.stock <= s.lowStockThreshold ? <Badge color="amber">{r.stock}</Badge> : r.stock}</Td>
              <Td>{statusBadge(r.p.status)}</Td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={page} pages={Math.ceil(total / PER_PAGE)} makeHref={qs} t={t} />
    </div>
  );
}
