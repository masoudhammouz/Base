import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { notFound } from "next/navigation";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { setRequestLocale } from "next-intl/server";
import { getPage } from "@/lib/catalog";
import { pick } from "@/lib/localized";

export async function generateMetadata({ params }: PageProps<"/[locale]/p/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = await getPage(decodeURIComponent(slug));
  return page ? { title: pick(page, "title", locale), alternates: localeAlternates(locale, `/p/${page.slug}`) } : NOT_FOUND_METADATA;
}

export default async function StaticPage({ params }: PageProps<"/[locale]/p/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = await getPage(decodeURIComponent(slug));
  if (!page) notFound();
  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">{pick(page, "title", locale)}</h1>
      <div className="whitespace-pre-line leading-loose text-neutral-700">{pick(page, "body", locale)}</div>
    </article>
  );
}
