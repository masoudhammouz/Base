import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getCollection } from "@/lib/catalog";
import { pick } from "@/lib/localized";
import { getSettings, getShareSettings } from "@/lib/settings";
import { shareImage, shareMeta, shortText, storeShare } from "@/lib/share-meta";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { localeAlternates } from "@/lib/seo";
import { Listing } from "@/components/store/listing";

/** A collection (season, drop, campaign…): the normal listing with filters, sort and sale prices. */
export async function generateMetadata({ params }: PageProps<"/[locale]/collections/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const [c, s, share] = await Promise.all([getCollection(decodeURIComponent(slug)), getSettings(), getShareSettings()]);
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
      path: `/collections/${c.slug}`,
    }),
    alternates: localeAlternates(locale, `/collections/${c.slug}`),
  };
}

export default async function CollectionPage({ params, searchParams }: PageProps<"/[locale]/collections/[slug]">) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  // Inactive or empty collections are not found, like empty categories.
  const c = await getCollection(decodeURIComponent(slug));
  if (!c) notFound();
  return (
    <Listing
      title={pick(c, "name", locale)}
      description={pick(c, "description", locale)}
      sp={sp}
      collectionIds={[c.id]}
      basePath={`/collections/${c.slug}`}
      locale={locale}
    />
  );
}
