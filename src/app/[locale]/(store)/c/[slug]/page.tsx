import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { notFound } from "next/navigation";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { setRequestLocale } from "next-intl/server";
import { getCategory, getCategoryTree } from "@/lib/catalog";
import { pick } from "@/lib/localized";
import { getSettings, getShareSettings } from "@/lib/settings";
import { shareImage, shareMeta, shortText, storeShare } from "@/lib/share-meta";
import { Listing } from "@/components/store/listing";
import { CategoryHeader } from "@/custom/CategoryHeader";

export async function generateMetadata({ params }: PageProps<"/[locale]/c/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const [c, s, share] = await Promise.all([getCategory(decodeURIComponent(slug)), getSettings(), getShareSettings()]);
  if (!c) return NOT_FOUND_METADATA;
  const name = pick(c, "name", locale);
  const store = storeShare(s, share, locale);
  return {
    title: name,
    description: pick(c, "description", locale) || undefined,
    // Link preview: its own title / description; its image if it has one, else the store's share image.
    ...shareMeta(store, locale, {
      title: `${name} | ${store.siteName}`,
      description: shortText(pick(c, "description", locale)) || store.description,
      image: shareImage(c.imageUrl, { alt: name, bg: "auto" }),
      path: `/c/${c.slug}`,
    }),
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
