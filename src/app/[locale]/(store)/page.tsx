import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { setRequestLocale } from "next-intl/server";
import { normalizeHomeSections } from "@/lib/theme";
import { resolveCountdown, resolveHero } from "@/lib/home-content";
import { getActiveBanners, getCategoryTree, getShippingZones, listProducts, type CategoryNode } from "@/lib/catalog";
import { getSettings, getShareSettings, toPublicSettings } from "@/lib/settings";
import { getHomeSaleCampaign } from "@/lib/sale-campaign";
import { shareMeta, storeShare } from "@/lib/share-meta";
import { pick } from "@/lib/localized";
import { toCardData, toZoneInfo } from "@/core/slot-data";
import type { HomeCategory } from "@/core/custom-types";
import { HomeExtra } from "@/custom/home-extra";
import { HomePage as HomePageSlot } from "@/custom/HomePage";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const [s, share] = await Promise.all([getSettings(), getShareSettings()]);
  // Same preview as the layout's, plus og:url.
  return { ...shareMeta(storeShare(s, share, locale), locale, { path: "" }), alternates: localeAlternates(locale, "") };
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const s = await getSettings();
  const pickedIds = s.featuredProductIds ?? [];
  const [banners, tree, featuredFlag, picked, latest, best, zones, saleCampaign] = await Promise.all([
    getActiveBanners(),
    getCategoryTree(),
    pickedIds.length ? Promise.resolve(null) : listProducts({ featured: true, perPage: 8 }),
    // Hand-picked products: published ones only (listProducts filters), in the admin's order.
    pickedIds.length ? listProducts({ ids: pickedIds, perPage: pickedIds.length }) : Promise.resolve(null),
    listProducts({ sort: "new", perPage: 8 }),
    listProducts({ sort: "best", perPage: 8, inStock: true }),
    getShippingZones(),
    getHomeSaleCampaign(locale),
  ]);
  const card = (items: Parameters<typeof toCardData>[0][]) => items.map((p) => toCardData(p, locale, s.currencyCode, s.lowStockThreshold));
  const featuredItems = picked?.items.length ? picked.items : (featuredFlag ?? (await listProducts({ featured: true, perPage: 8 }))).items;

  // Hand-picked categories (visible ones, any level), else the top-level tree.
  const flat = new Map<number, CategoryNode>();
  for (const c of tree) for (const n of [c, ...c.children]) flat.set(n.id, n);
  const pickedCats = (s.featuredCategoryIds ?? []).map((id) => flat.get(id)).filter((c): c is CategoryNode => !!c);
  const toHomeCat = (c: CategoryNode): HomeCategory => ({
    id: c.id,
    slug: c.slug,
    name: pick(c, "name", locale),
    imageUrl: c.imageUrl,
    accentColor: c.accentColor,
    productCount: c.productCount,
  });

  return (
    <HomePageSlot
      locale={locale}
      settings={toPublicSettings(s)}
      storeName={pick(s, "storeName", locale)}
      tagline={pick(s, "tagline", locale)}
      sections={normalizeHomeSections(s.homeSections).filter((x) => x.enabled).map((x) => x.key)}
      hero={resolveHero(s.hero, locale)}
      countdown={resolveCountdown(s.countdown, locale)}
      banners={banners.map((b) => ({
        id: b.id,
        title: pick(b, "title", locale),
        subtitle: pick(b, "subtitle", locale),
        imageDesktop: b.imageDesktop,
        imageMobile: b.imageMobile,
        href: b.linkUrl ? (b.linkUrl.startsWith("/") ? `/${locale}${b.linkUrl}` : b.linkUrl) : null,
      }))}
      categories={(pickedCats.length ? pickedCats : tree).map(toHomeCat)}
      categoriesPicked={pickedCats.length > 0}
      categoryTree={tree}
      newArrivals={card(latest.items)}
      featured={card(featuredItems)}
      featuredPicked={!!picked?.items.length}
      bestSellers={card(best.items)}
      minDeliveryFee={zones.length ? Math.min(...zones.map((z) => Number(z.price))) : null}
      zones={toZoneInfo(zones, locale)}
      exchangeDays={s.exchangeDays}
      saleCampaign={saleCampaign}
      extra={<HomeExtra locale={locale} />}
    />
  );
}
