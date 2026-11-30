import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { notFound } from "next/navigation";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { setRequestLocale } from "next-intl/server";
import { getProduct, getShippingZones, listProducts } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { defaultOgImages } from "@/lib/site-url";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { ProductGrid } from "@/components/store/product-card";
import { toCardData } from "@/core/slot-data";
import { ProductCard } from "@/custom/ProductCard";
import { ProductView } from "./product-view";

export async function generateMetadata({ params }: PageProps<"/[locale]/products/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const [p, s] = await Promise.all([getProduct(decodeURIComponent(slug)), getSettings()]);
  if (!p) return NOT_FOUND_METADATA;
  const name = pick(p, "name", locale);
  const desc = (pick(p, "description", locale) || name).slice(0, 160);
  const image = p.images[0]?.url;
  return {
    title: name,
    description: desc,
    // This openGraph replaces the layout's, so fall back to the default share image here.
    openGraph: { title: name, description: desc, images: image ? [{ url: img(image, 1200), width: 1200 }] : defaultOgImages(s.ogImageUrl), type: "website" },
    alternates: localeAlternates(locale, `/products/${p.slug}`),
  };
}

export default async function ProductPage({ params }: PageProps<"/[locale]/products/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = tr(locale);
  const product = await getProduct(decodeURIComponent(slug));
  if (!product) notFound();

  const [s, zones, related] = await Promise.all([
    getSettings(),
    getShippingZones(),
    product.category ? listProducts({ categoryIds: [product.category.id], excludeId: product.id, perPage: 8, inStock: true }) : Promise.resolve({ items: [], total: 0 }),
  ]);
  const name = pick(product, "name", locale);
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    image: product.images.slice(0, 5).map((i) => img(i.url, 1200)),
    description: pick(product, "description", locale) || name,
    sku: product.variants[0]?.sku,
    offers: {
      "@type": "Offer",
      priceCurrency: s.currencyCode,
      price: product.salePrice ?? product.price,
      availability: product.variants.some((v) => v.stock > 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `${site}/${locale}/products/${product.slug}`,
    },
  };

  return (
    <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav className="mb-4 flex flex-wrap gap-1 text-xs text-neutral-500">
        <Link href="/" className="hover:text-primary">
          {t("الرئيسية", "Home")}
        </Link>
        {product.category && (
          <>
            <span>/</span>
            <Link href={`/c/${product.category.slug}`} className="hover:text-primary">
              {pick(product.category, "name", locale)}
            </Link>
          </>
        )}
      </nav>

      <ProductView
        product={product}
        settings={{
          currency: s.currencyCode,
          lowStock: s.lowStockThreshold,
          whatsapp: s.whatsapp,
          exchangeDays: s.exchangeDays,
          site,
          sizeAssistant: s.showSizeAssistant,
        }}
        zones={zones}
      />

      {related.items.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-4 text-xl font-bold">{t("ممكن يعجبك كمان", "You may also like")}</h2>
          <ProductGrid>
            {related.items.map((p) => (
              <ProductCard key={p.id} product={toCardData(p, locale, s.currencyCode, s.lowStockThreshold)} locale={locale} />
            ))}
          </ProductGrid>
        </section>
      )}
    </div>
  );
}
