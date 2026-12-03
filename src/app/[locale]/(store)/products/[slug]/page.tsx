import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { notFound } from "next/navigation";
import { NOT_FOUND_METADATA } from "@/lib/not-found";
import { setRequestLocale } from "next-intl/server";
import { getProduct, getShippingZones, listProducts } from "@/lib/catalog";
import { getSettings, getShareSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { shareImage, shareMeta, shortText, storeShare } from "@/lib/share-meta";
import { displayPrice } from "@/lib/display-price";
import { formatPrice } from "@/lib/utils";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { ProductGrid } from "@/components/store/product-card";
import { toCardData } from "@/core/slot-data";
import { ProductCard } from "@/custom/ProductCard";
import { ProductView } from "./product-view";

export async function generateMetadata({ params }: PageProps<"/[locale]/products/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const [p, s, share] = await Promise.all([getProduct(decodeURIComponent(slug)), getSettings(), getShareSettings()]);
  if (!p) return NOT_FOUND_METADATA;
  const name = pick(p, "name", locale);
  const desc = (pick(p, "description", locale) || name).slice(0, 160);
  // Link preview: "Name | Store", short description + the price checkout charges, main photo at 1200×630 JPG.
  const store = storeShare(s, share, locale);
  const price = formatPrice(displayPrice(p, locale, s.currencyCode).price, s.currencyCode, locale);
  const shareDesc = `${shortText(pick(p, "description", locale) || name)} · ${price}`;
  return {
    title: name,
    description: desc,
    ...shareMeta(store, locale, {
      title: `${name} | ${store.siteName}`,
      description: shareDesc,
      image: shareImage(p.images[0]?.url, { alt: name, bg: "auto" }),
      path: `/products/${p.slug}`,
    }),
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
