import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getCollection } from "@/lib/catalog";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { localeAlternates } from "@/lib/seo";
import { Listing } from "@/components/store/listing";

/** A collection (season, drop, campaign…): the normal listing with filters, sort and sale prices. */
export async function generateMetadata({ params }: PageProps<"/[locale]/collections/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const c = await getCollection(decodeURIComponent(slug));
  if (!c) return NOT_FOUND_METADATA;
  return {
    title: pick(c, "name", locale),
    description: pick(c, "description", locale) || undefined,
    openGraph: c.imageUrl ? { images: [img(c.imageUrl, 1200)] } : undefined,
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
