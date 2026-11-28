import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { tr } from "@/lib/t";
import { Listing } from "@/components/store/listing";

export async function generateMetadata({ params, searchParams }: PageProps<"/[locale]/shop">): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = tr(locale);
  return { title: sp.q ? `${t("بحث", "Search")}: ${sp.q}` : sp.sale ? t("العروض", "Sale") : t("كل المنتجات", "All products") };
}

export default async function ShopPage({ params, searchParams }: PageProps<"/[locale]/shop">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = tr(locale);
  const title = sp.q ? `${t("نتائج البحث عن", "Results for")} «${String(sp.q).slice(0, 60)}»` : sp.sale ? t("العروض", "Sale") : t("كل المنتجات", "All products");
  return <Listing title={title} sp={sp} basePath="/shop" locale={locale} />;
}
