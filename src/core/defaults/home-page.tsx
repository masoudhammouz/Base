import { Fragment, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { HomePageProps, ProductCardData } from "@/core/custom-types";
import type { HomeSectionKey } from "@/lib/theme";
import { img, srcSet } from "@/lib/images";
import { tr } from "@/lib/t";
import { formatPrice } from "@/lib/utils";
import { ProductGrid } from "@/components/store/product-card";
import { ProductCard } from "@/custom/ProductCard";
import { Countdown } from "./countdown";

/**
 * Base home page body (default of src/custom/HomePage.tsx): the sections in
 * the admin's order, then `extra` (src/custom/home-extra.tsx).
 */
export function DefaultHomePage(props: HomePageProps) {
  const { locale, settings: s, storeName: name, tagline, sections: order, hero, countdown, banners, categories, newArrivals, featured, bestSellers, minDeliveryFee: minFee, extra } = props;
  const t = tr(locale);

  const section = (title: string, items: ProductCardData[], href: string, first = false) =>
    items.length > 0 && (
      <section className="mx-auto max-w-7xl px-3 py-8 sm:px-6">
        <div className="mb-4 flex items-end justify-between">
          <h2 className="text-xl font-bold sm:text-2xl">{title}</h2>
          <Link href={href} className="text-sm text-neutral-600 hover:text-primary">
            {t("عرض الكل ←", "View all →")}
          </Link>
        </div>
        <ProductGrid>
          {items.map((p, i) => (
            <ProductCard key={p.id} product={p} locale={locale} priority={first && i < 4} />
          ))}
        </ProductGrid>
      </section>
    );

  const showHero = order.includes("hero") && hero !== null;
  const showBanners = order.includes("banners") && banners.length > 0;
  // Exactly one h1 whatever the settings: the hero title, else the welcome block's store name,
  // else a visually hidden one (e.g. hero without a title, or banners only).
  const heroH1 = showHero && !!hero?.title;
  const welcomeH1 = order.includes("banners") && banners.length === 0 && !showHero;
  // The first product grid gets image priority when no banner/hero image is above it.
  const firstGrid = order.find((k) => (k === "new" && newArrivals.length) || (k === "featured" && featured.length) || (k === "best" && bestSellers.length));
  const priorityFor = (k: HomeSectionKey) => !showBanners && !showHero && k === firstGrid;

  const blocks: Record<HomeSectionKey, ReactNode> = {
    hero: hero && (
      <section className={`relative ${hero.image ? "text-white" : "bg-primary text-white"}`}>
        {hero.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img(hero.image, 1600)}
            srcSet={srcSet(hero.image, [640, 1080, 1400, 1920])}
            sizes="100vw"
            alt=""
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className={`relative ${hero.image ? "bg-gradient-to-t from-black/60 via-black/20 to-transparent" : ""}`}>
          <div className={`mx-auto flex max-w-7xl flex-col items-center justify-end gap-4 px-6 text-center ${hero.image ? "min-h-[70vh] py-12 sm:min-h-[60vh]" : "py-16 sm:py-24"}`}>
            {hero.title && <h1 className="text-4xl font-bold sm:text-6xl">{hero.title}</h1>}
            {hero.subtitle && <p className="max-w-2xl text-lg opacity-90">{hero.subtitle}</p>}
            {(hero.primary || hero.secondary) && (
              <div className="mt-2 flex flex-wrap justify-center gap-3">
                {hero.primary && (
                  <a href={hero.primary.href} className="rounded-full bg-white px-8 py-3 font-bold text-neutral-900">
                    {hero.primary.text}
                  </a>
                )}
                {hero.secondary && (
                  <a href={hero.secondary.href} className="rounded-full border border-white px-8 py-3 font-bold text-white">
                    {hero.secondary.text}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    ),

    banners:
      banners.length > 0 ? (
        <section className="relative">
          <div className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none]">
            {banners.map((b, i) => {
              const inner = (
                <div className="relative w-full shrink-0 snap-center">
                  <picture>
                    {b.imageMobile && <source media="(max-width: 640px)" srcSet={srcSet(b.imageMobile, [480, 640, 828, 1080]) ?? img(b.imageMobile, 828)} />}
                    <img
                      src={img(b.imageDesktop, 1600)}
                      srcSet={srcSet(b.imageDesktop, [640, 1080, 1400, 1920])}
                      sizes="100vw"
                      alt={b.title || name}
                      loading={i === 0 ? "eager" : "lazy"}
                      fetchPriority={i === 0 ? "high" : undefined}
                      className="aspect-[4/5] w-full object-cover sm:aspect-[21/9]"
                    />
                  </picture>
                  {(b.title || b.subtitle) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-end gap-2 bg-gradient-to-t from-black/50 via-transparent to-transparent p-8 text-center text-white">
                      {b.title && <h2 className="text-3xl font-bold sm:text-5xl">{b.title}</h2>}
                      {b.subtitle && <p className="text-base sm:text-lg">{b.subtitle}</p>}
                      {b.href && <span className="mt-2 rounded-full bg-white px-6 py-2 text-sm font-bold text-neutral-900">{t("تسوّق الآن", "Shop now")}</span>}
                    </div>
                  )}
                </div>
              );
              return b.href ? (
                <a key={b.id} href={b.href} className="w-full shrink-0 snap-center">
                  {inner}
                </a>
              ) : (
                <div key={b.id} className="w-full shrink-0 snap-center">
                  {inner}
                </div>
              );
            })}
          </div>
        </section>
      ) : showHero ? null : (
        // No banners and no hero set: a simple welcome block.
        <section className="bg-primary text-white">
          <div className="mx-auto flex max-w-7xl flex-col items-center gap-4 px-6 py-16 text-center sm:py-24">
            <h1 className="text-4xl font-bold sm:text-6xl">{name}</h1>
            {tagline && <p className="text-lg opacity-90">{tagline}</p>}
            <Link href="/shop" className="mt-2 rounded-full bg-white px-8 py-3 font-bold text-primary">
              {t("تسوّق الآن", "Shop now")}
            </Link>
          </div>
        </section>
      ),

    countdown: countdown && (
      <section className="mx-auto max-w-7xl px-3 pt-8 sm:px-6">
        <Countdown countdown={countdown} />
      </section>
    ),

    "trust-bar": (
      <div className="border-b bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-3 gap-2 px-3 py-3 text-center text-[11px] text-neutral-700 sm:text-sm">
          <p>💵 {t("الدفع عند الاستلام", "Cash on delivery")}</p>
          <p>🚚 {minFee !== null ? t(`توصيل من ${formatPrice(minFee, s.currencyCode, locale)}`, `Delivery from ${formatPrice(minFee, s.currencyCode, locale)}`, `משלוח החל מ־${formatPrice(minFee, s.currencyCode, locale)}`) : t("توصيل لكل المناطق", "Delivery everywhere")}</p>
          <p>🔁 {t("تبديل المقاس", "Size exchange")}</p>
        </div>
      </div>
    ),

    categories: categories.length > 0 && (
      <section className="mx-auto max-w-7xl px-3 pt-8 sm:px-6">
        <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] sm:grid sm:grid-cols-4 lg:grid-cols-6">
          {categories.map((c) => (
            <Link key={c.id} href={`/c/${c.slug}`} className="group w-28 shrink-0 text-center sm:w-auto">
              <div className="aspect-square overflow-hidden rounded-card bg-neutral-100" style={c.accentColor ? { background: c.accentColor } : undefined}>
                {c.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img(c.imageUrl, 360)} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                )}
              </div>
              <p className="mt-2 text-sm font-medium">{c.name}</p>
            </Link>
          ))}
        </div>
      </section>
    ),

    new: section(t("وصل حديثاً", "New arrivals"), newArrivals, "/shop?sort=new", priorityFor("new")),
    featured: section(t("مختارات", "Featured"), featured, "/shop", priorityFor("featured")),
    best: section(t("الأكثر مبيعاً", "Best sellers"), bestSellers, "/shop?sort=best", priorityFor("best")),
  };

  return (
    <>
      {!heroH1 && !welcomeH1 && <h1 className="sr-only">{name}</h1>}
      {order.map((k) => (
        <Fragment key={k}>{blocks[k]}</Fragment>
      ))}

      {newArrivals.length === 0 && (
        <p className="mx-auto max-w-7xl px-6 py-16 text-center text-neutral-500">{t("المنتجات رح تنضاف قريباً.", "Products coming soon.")}</p>
      )}

      {extra}
    </>
  );
}
