import { asc } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { Link } from "@/i18n/navigation";
import { Badge, LinkButton, PageHeader, Table, Td } from "@/components/ui";

export default async function PagesPage({ params }: PageProps<"/[locale]/admin/pages">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const pages = await db.select().from(schema.pages).orderBy(asc(schema.pages.sortOrder));
  return (
    <div className="max-w-4xl">
      <PageHeader title={t("الصفحات", "Pages")} actions={<LinkButton href="/admin/pages/new">{t("+ صفحة جديدة", "+ New page")}</LinkButton>} />
      <Table head={[t("العنوان", "Title"), t("الرابط", "URL"), t("بالفوتر", "In footer"), t("الحالة", "Status")]}>
        {pages.map((p) => (
          <tr key={p.id}>
            <Td>
              <Link href={`/admin/pages/${p.id}`} className="font-medium hover:underline">
                {pick(p, "title", locale)}
              </Link>
            </Td>
            <Td>
              <span dir="ltr" className="text-xs text-neutral-500">
                /p/{p.slug}
              </span>
            </Td>
            <Td>{p.showInFooter ? "✓" : "—"}</Td>
            <Td>{p.isActive ? <Badge color="green">{t("منشورة", "Published")}</Badge> : <Badge>{t("مخفية", "Hidden")}</Badge>}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
