import { asc, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td } from "@/components/ui";

export default async function CategoriesPage({ params }: PageProps<"/[locale]/admin/categories">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);

  const rows = await db
    .select({
      c: schema.categories,
      products: sql<number>`(select count(*)::int from ${schema.products} p where p.category_id = ${qcol(schema.categories)})`,
    })
    .from(schema.categories)
    .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id));

  // Parents first, children right under them.
  const parents = rows.filter((r) => !r.c.parentId);
  const ordered = parents.flatMap((p) => [p, ...rows.filter((r) => r.c.parentId === p.c.id)]);
  const orphans = rows.filter((r) => r.c.parentId && !rows.some((p) => p.c.id === r.c.parentId));

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={t("التصنيفات", "Categories")}
        subtitle={t("مستويين: تصنيف رئيسي وتحته فرعي. جدول المقاسات بينحط على التصنيف.", "Two levels. Size charts live on the category.")}
        actions={<LinkButton href="/admin/categories/new">{t("+ تصنيف جديد", "+ New category")}</LinkButton>}
      />
      {rows.length === 0 ? (
        <EmptyState action={<LinkButton href="/admin/categories/new">{t("أضف أول تصنيف", "Add the first category")}</LinkButton>}>
          {t("ما في تصنيفات لسا", "No categories yet")}
        </EmptyState>
      ) : (
        <Table head={["", t("الاسم", "Name"), t("المنتجات", "Products"), t("جدول مقاسات", "Size chart"), t("الحالة", "Status")]}>
          {[...ordered, ...orphans].map(({ c, products }) => (
            <tr key={c.id} className="hover:bg-neutral-50">
              <Td className="w-14">
                {c.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img(c.imageUrl, 96)} alt="" className="h-10 w-10 rounded-lg object-cover" />
                ) : (
                  <div className="h-10 w-10 rounded-lg bg-neutral-100" />
                )}
              </Td>
              <Td>
                <Link href={`/admin/categories/${c.id}`} className="font-medium hover:underline">
                  {c.parentId ? <span className="text-neutral-400">↳ </span> : null}
                  {pick(c, "name", locale)}
                </Link>
                <div className="text-xs text-neutral-400" dir="ltr">/{c.slug}</div>
              </Td>
              <Td>{products}</Td>
              <Td>{c.sizeChart?.rows?.length ? <Badge color="green">✓</Badge> : <Badge>—</Badge>}</Td>
              <Td>{c.isActive ? <Badge color="green">{t("ظاهر", "Visible")}</Badge> : <Badge>{t("مخفي", "Hidden")}</Badge>}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
