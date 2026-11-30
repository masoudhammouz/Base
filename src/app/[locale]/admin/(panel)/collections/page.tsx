import { asc, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { requirePageUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { Link } from "@/i18n/navigation";
import { ActionForm } from "@/components/form";
import { Badge, EmptyState, Field, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { moveCollection, saveCollectionsLabel, toggleCollection } from "./actions";

export default async function CollectionsPage({ params }: PageProps<"/[locale]/admin/collections">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const C = schema.collections;

  const [rows, s] = await Promise.all([
    db
      .select({
        c: C,
        products: sql<number>`(select count(*)::int from ${schema.productCollections} pc where pc.collection_id = ${qcol(C)})`,
        published: sql<number>`(select count(*)::int from ${schema.productCollections} pc join ${schema.products} p on p.id = pc.product_id where pc.collection_id = ${qcol(C)} and p.status = 'active')`,
      })
      .from(C)
      .orderBy(asc(C.sortOrder), asc(C.id)),
    getSettings(),
  ]);

  const arrow = "inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-neutral-300 bg-white text-base disabled:opacity-30";

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={t("المجموعات", "Collections")}
        subtitle={t(
          "مجموعات بتجمع منتجات من أكثر من تصنيف: مواسم، إصدارات، حملات. المنتج إله تصنيف واحد بس ممكن يكون بأكثر من مجموعة.",
          "Groups across categories: seasons, drops, campaigns. A product has one category but can be in several collections.",
        )}
        actions={<LinkButton href="/admin/collections/new">{t("+ مجموعة جديدة", "+ New collection")}</LinkButton>}
      />

      {rows.length === 0 ? (
        <EmptyState action={<LinkButton href="/admin/collections/new">{t("أضف أول مجموعة", "Add the first collection")}</LinkButton>}>
          {t("ما في مجموعات لسا. المتجر ما بيتغير لحد ما تضيف وحدة.", "No collections yet. The store looks the same until you add one.")}
        </EmptyState>
      ) : (
        <Table head={[t("الترتيب", "Order"), "", t("الاسم", "Name"), t("المنتجات", "Products"), t("الحالة", "Status")]}>
          {rows.map(({ c, products, published }, i) => (
            <tr key={c.id} className="hover:bg-neutral-50">
              <Td className="w-24">
                <div className="flex gap-1">
                  <ActionForm action={moveCollection} successText={t("انحفظ الترتيب", "Order saved")}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="dir" value="up" />
                    <button className={arrow} disabled={i === 0} aria-label={t("لفوق", "Move up")}>
                      ↑
                    </button>
                  </ActionForm>
                  <ActionForm action={moveCollection} successText={t("انحفظ الترتيب", "Order saved")}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="dir" value="down" />
                    <button className={arrow} disabled={i === rows.length - 1} aria-label={t("لتحت", "Move down")}>
                      ↓
                    </button>
                  </ActionForm>
                </div>
              </Td>
              <Td className="w-14">
                {c.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img(c.imageUrl, 96)} alt="" className="h-10 w-10 rounded-lg object-cover" />
                ) : (
                  <div className="h-10 w-10 rounded-lg" style={{ background: c.accentColor ?? "#f5f5f5" }} />
                )}
              </Td>
              <Td>
                <Link href={`/admin/collections/${c.id}`} className="font-medium hover:underline">
                  {pick(c, "name", locale)}
                </Link>
                <div className="text-xs text-neutral-400" dir="ltr">
                  /collections/{c.slug}
                </div>
              </Td>
              <Td>
                <Link href={`/admin/products?collection=${c.id}`} className="hover:underline">
                  {products}
                </Link>
                {published !== products && <span className="ms-1 text-xs text-neutral-400">({published} {t("منشور", "published")})</span>}
              </Td>
              <Td>
                <ActionForm action={toggleCollection} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="active" value={c.isActive ? "0" : "1"} />
                  {c.isActive ? (published > 0 ? <Badge color="green">{t("ظاهرة", "Visible")}</Badge> : <Badge color="amber">{t("فاضية — مخفية", "Empty — hidden")}</Badge>) : <Badge>{t("مخفية", "Hidden")}</Badge>}
                  <button className="text-xs text-neutral-600 underline">{c.isActive ? t("إخفاء", "Hide") : t("إظهار", "Show")}</button>
                </ActionForm>
              </Td>
            </tr>
          ))}
        </Table>
      )}

      <section className="rounded-2xl border bg-white p-5">
        <h2 className="font-semibold">{t("اسم الفلتر بالمتجر", "Filter name in the store")}</h2>
        <p className="mt-1 text-sm text-neutral-500">
          {t(
            "بيطلع فوق المنتجات بصفحة كل المنتجات وصفحات التصنيفات، لما يكون في منتجات بمجموعات. مثلاً «الموسم».",
            "Shown above the products on the shop and category pages when some products are in collections. E.g. «Season».",
          )}
        </p>
        <ActionForm action={saveCollectionsLabel} className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label={t("بالعربي", "Arabic")}>
            <input name="collectionsLabelAr" defaultValue={s.collectionsLabelAr ?? ""} placeholder="المجموعة" dir="rtl" className="input" maxLength={60} />
          </Field>
          <Field label={t("بالإنجليزي", "English")}>
            <input name="collectionsLabelEn" defaultValue={s.collectionsLabelEn ?? ""} placeholder="Collection" dir="ltr" className="input" maxLength={60} />
          </Field>
          <button className="btn-primary">{t("حفظ", "Save")}</button>
        </ActionForm>
      </section>
    </div>
  );
}
