import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { notFound } from "next/navigation";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { setRequestLocale } from "next-intl/server";
import { getCategory, getCategoryTree } from "@/lib/catalog";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { Listing } from "@/components/store/listing";
import { CategoryHeader } from "@/custom/CategoryHeader";

export async function generateMetadata({ params }: PageProps<"/[locale]/c/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const c = await getCategory(decodeURIComponent(slug));
  if (!c) return NOT_FOUND_METADATA;
  return {
    title: pick(c, "name", locale),
    description: pick(c, "description", locale) || undefined,
    openGraph: c.imageUrl ? { images: [img(c.imageUrl, 1200)] } : undefined,
    alternates: localeAlternates(locale, `/c/${c.slug}`),
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/[locale]/c/[slug]">) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const [c, tree] = await Promise.all([getCategory(decodeURIComponent(slug)), getCategoryTree()]);
  if (!c) notFound();
  return (
    <Listing
      title={pick(c, "name", locale)}
      description={pick(c, "description", locale)}
      sp={sp}
      categoryIds={c.ids}
      basePath={`/c/${c.slug}`}
      locale={locale}
      header={
        <CategoryHeader
          locale={locale}
          category={{
            id: c.id,
            slug: c.slug,
            name: pick(c, "name", locale),
            description: pick(c, "description", locale),
            imageUrl: c.imageUrl,
            accentColor: c.accentColor,
            parent: c.parent ? { id: c.parent.id, slug: c.parent.slug, name: pick(c.parent, "name", locale) } : null,
            productCount: c.productCount,
          }}
          categoryTree={tree}
        />
      }
    />
  );
}
