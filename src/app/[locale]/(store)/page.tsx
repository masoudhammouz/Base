import { setRequestLocale } from "next-intl/server";
import { getActiveBanners, getCategoryTree, getShippingZones, listProducts } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { img, srcSet } from "@/lib/images";
import { tr } from "@/lib/t";
import { formatPrice } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { ProductCard, ProductGrid } from "@/components/store/product-card";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = tr(locale);
  const [s, banners, tree, featured, latest, best, zones] = await Promise.all([
    getSettings(),
    getActiveBanners(),
    getCategoryTree(),
    listProducts({ featured: true, perPage: 8 }),
    listProducts({ sort: "new", perPage: 8 }),
    listProducts({ sort: "best", perPage: 8, inStock: true }),
    getShippingZones(),
  ]);
  const name = pick(s, "storeName", locale);
  const minFee = zones.length ? Math.min(...zones.map((z) => Number(z.price))) : null;

  const section = (title: string, items: typeof latest.items, href: string, first = false) =>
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
            <ProductCard key={p.id} p={p} locale={locale} currency={s.currencyCode} lowStock={s.lowStockThreshold} priority={first && i < 4} />
          ))}
        </ProductGrid>
      </section>
    );

  return (
    <>
      {banners.length > 0 ? (
        <section className="relative">
          <div className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none]">
            {banners.map((b, i) => {
              const title = pick(b, "title", locale);
              const sub = pick(b, "subtitle", locale);
              const inner = (
                <div className="relative w-full shrink-0 snap-center">
                  <picture>
                    {b.imageMobile && <source media="(max-width: 640px)" srcSet={srcSet(b.imageMobile, [480, 640, 828, 1080]) ?? img(b.imageMobile, 828)} />}
                    <img
                      src={img(b.imageDesktop, 1600)}
                      srcSet={srcSet(b.imageDesktop, [640, 1080, 1400, 1920])}
                      sizes="100vw"
                      alt={title || name}
                      loading={i === 0 ? "eager" : "lazy"}
                      fetchPriority={i === 0 ? "high" : undefined}
                      className="aspect-[4/5] w-full object-cover sm:aspect-[21/9]"
                    />
                  </picture>
                  {(title || sub) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-end gap-2 bg-gradient-to-t from-black/50 via-transparent to-transparent p-8 text-center text-white">
                      {title && <h2 className="text-3xl font-bold sm:text-5xl">{title}</h2>}
                      {sub && <p className="text-base sm:text-lg">{sub}</p>}
                      {b.linkUrl && <span className="mt-2 rounded-full bg-white px-6 py-2 text-sm font-bold text-neutral-900">{t("تسوّق الآن", "Shop now")}</span>}
                    </div>
                  )}
                </div>
              );
              return b.linkUrl ? (
                <a key={b.id} href={b.linkUrl.startsWith("/") ? `/${locale}${b.linkUrl}` : b.linkUrl} className="w-full shrink-0 snap-center">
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
      ) : (
        <section className="bg-primary text-white">
          <div className="mx-auto flex max-w-7xl flex-col items-center gap-4 px-6 py-16 text-center sm:py-24">
            <h1 className="text-4xl font-bold sm:text-6xl">{name}</h1>
            {pick(s, "tagline", locale) && <p className="text-lg opacity-90">{pick(s, "tagline", locale)}</p>}
            <Link href="/shop" className="mt-2 rounded-full bg-white px-8 py-3 font-bold text-primary">
              {t("تسوّق الآن", "Shop now")}
            </Link>
          </div>
        </section>
      )}

      <div className="border-b bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-3 gap-2 px-3 py-3 text-center text-[11px] text-neutral-700 sm:text-sm">
          <p>💵 {t("الدفع عند الاستلام", "Cash on delivery")}</p>
          <p>🚚 {minFee !== null ? t(`توصيل من ${formatPrice(minFee, s.currencyCode, locale)}`, `Delivery from ${formatPrice(minFee, s.currencyCode, locale)}`) : t("توصيل لكل المناطق", "Delivery everywhere")}</p>
          <p>🔁 {t("تبديل المقاس", "Size exchange")}</p>
        </div>
      </div>

      {tree.length > 0 && (
        <section className="mx-auto max-w-7xl px-3 pt-8 sm:px-6">
          <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] sm:grid sm:grid-cols-4 lg:grid-cols-6">
            {tree.map((c) => (
              <Link key={c.id} href={`/c/${c.slug}`} className="group w-28 shrink-0 text-center sm:w-auto">
                <div className="aspect-square overflow-hidden rounded-2xl bg-neutral-100">
                  {c.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img(c.imageUrl, 360)} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                  )}
                </div>
                <p className="mt-2 text-sm font-medium">{pick(c, "name", locale)}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {section(t("وصل حديثاً", "New arrivals"), latest.items, "/shop?sort=new", banners.length === 0)}
      {section(t("مختارات", "Featured"), featured.items, "/shop")}
      {section(t("الأكثر مبيعاً", "Best sellers"), best.items, "/shop?sort=best")}

      {latest.items.length === 0 && (
        <p className="mx-auto max-w-7xl px-6 py-16 text-center text-neutral-500">{t("المنتجات رح تنضاف قريباً.", "Products coming soon.")}</p>
      )}
    </>
  );
}
