import { asc } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState, LinkButton, PageHeader } from "@/components/ui";

export default async function BannersPage({ params }: PageProps<"/[locale]/admin/banners">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const banners = await db.select().from(schema.banners).orderBy(asc(schema.banners.sortOrder), asc(schema.banners.id));

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={t("البنرات", "Banners")}
        subtitle={t("الصور الكبيرة بأول الصفحة الرئيسية. حط صورة للموبايل (طولية) وصورة للكمبيوتر (عرضية).", "Big images at the top of the home page. Add a portrait image for mobile and a wide one for desktop.")}
        actions={<LinkButton href="/admin/banners/new">{t("+ بنر جديد", "+ New banner")}</LinkButton>}
      />
      {banners.length === 0 ? (
        <EmptyState>{t("ما في بنرات — الرئيسية بتعرض اسم المتجر بدالها", "No banners — the home page shows the store name instead")}</EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {banners.map((b) => (
            <Link key={b.id} href={`/admin/banners/${b.id}`} className="overflow-hidden rounded-2xl border bg-white hover:shadow">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img(b.imageDesktop, 640)} alt="" className="aspect-[21/9] w-full object-cover" />
              <div className="flex items-center justify-between p-3 text-sm">
                <span>{pick(b, "title", locale) || "—"}</span>
                {b.isActive ? <Badge color="green">{t("ظاهر", "Visible")}</Badge> : <Badge>{t("مخفي", "Hidden")}</Badge>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
