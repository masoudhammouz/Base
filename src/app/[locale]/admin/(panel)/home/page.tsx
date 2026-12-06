import { asc, desc } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { getSaleCampaignSettings } from "@/lib/sale-campaign";
import { cloudinaryConfigured } from "@/lib/cloudinary";
import { toLocalInput } from "@/lib/tz";
import { tr } from "@/lib/t";
import { PageHeader } from "@/components/ui";
import { HomeForm } from "./home-form";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/home">) {
  const { locale } = await params;
  return { title: tr(locale)("الصفحة الرئيسية", "Home page") };
}

export default async function HomeContentPage({ params }: PageProps<"/[locale]/admin/home">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);

  const [s, sale, products, categories] = await Promise.all([
    getSettings(),
    getSaleCampaignSettings(),
    db
      .select({ id: schema.products.id, nameAr: schema.products.nameAr, nameEn: schema.products.nameEn, status: schema.products.status })
      .from(schema.products)
      .orderBy(desc(schema.products.createdAt))
      .limit(3000),
    db
      .select({
        id: schema.categories.id,
        nameAr: schema.categories.nameAr,
        nameEn: schema.categories.nameEn,
        parentId: schema.categories.parentId,
        isActive: schema.categories.isActive,
      })
      .from(schema.categories)
      .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id)),
  ]);

  // The new list, or the legacy single announcement as its first message.
  const announcements = s.announcements?.length
    ? s.announcements
    : s.announcementAr || s.announcementEn
      ? [{ ar: s.announcementAr ?? "", en: s.announcementEn ?? "" }]
      : [];

  return (
    <div className="max-w-4xl">
      <PageHeader title={t("الصفحة الرئيسية", "Home page")} />
      <p className="mb-6 text-sm text-neutral-600">
        {t(
          "محتوى الصفحة الرئيسية وشريط الإعلانات. أي حقل بتتركه فاضي ما بيطلع. ترتيب الأقسام وإظهارها من الإعدادات ← الشكل والألوان.",
          "Home page content and the announcement bar. Anything left empty is simply not shown. Section order and visibility: Settings → Look & colors.",
        )}
      </p>
      <HomeForm
        canUpload={cloudinaryConfigured()}
        initial={{
          announcements,
          announcementEnabled: s.announcementEnabled,
          hero: s.hero ?? {},
          featuredProductIds: s.featuredProductIds ?? [],
          featuredCategoryIds: s.featuredCategoryIds ?? [],
          countdown: { ...(s.countdown ?? {}), endsAt: toLocalInput(s.countdown?.endsAt || null) },
        }}
        sale={sale}
        products={products}
        categories={categories}
      />
    </div>
  );
}
