import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { tr } from "@/lib/t";
import { Listing } from "@/components/store/listing";

export async function generateMetadata({ params, searchParams }: PageProps<"/[locale]/shop">): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = tr(locale);
  return {
    title: sp.q ? `${t("بحث", "Search")}: ${sp.q}` : t("كل المنتجات", "All products"),
    alternates: localeAlternates(locale, "/shop"),
    robots: sp.q ? { index: false } : undefined,
  };
}

export default async function ShopPage({ params, searchParams }: PageProps<"/[locale]/shop">) {
  const { locale } = await params;
  const sp = await searchParams;
  // Old links (banners, bookmarks) to the sale filter now go to the /sale page.
  if (sp.sale === "1") redirect(`/${locale}/sale`);
  setRequestLocale(locale);
  const t = tr(locale);
  const title = sp.q ? `${t("نتائج البحث عن", "Results for")} «${String(sp.q).slice(0, 60)}»` : t("كل المنتجات", "All products");
  return <Listing title={title} sp={sp} basePath="/shop" locale={locale} />;
}
