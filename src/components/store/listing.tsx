import { getCollectionOptions, getFilterOptions, getSleeveFilter, listProducts, type ProductQuery } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import type { ReactNode } from "react";
import { ProductGrid } from "./product-card";
import { toCardData } from "@/core/slot-data";
import { ProductCard } from "@/custom/ProductCard";
import { AutoSubmit } from "./auto-submit";
import { Pagination } from "@/components/ui";
import { byLocale } from "@/lib/localized";

type SP = Record<string, string | string[] | undefined>;

export function parseListingParams(sp: SP): ProductQuery & { valueIds: number[] } {
  const arr = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[]) : sp[k] ? [String(sp[k])] : []);
  const num = (k: string) => (sp[k] && !Number.isNaN(Number(sp[k])) && String(sp[k]) !== "" ? Number(sp[k]) : undefined);
  const sort = ["new", "price_asc", "price_desc", "best"].includes(String(sp.sort)) ? (String(sp.sort) as ProductQuery["sort"]) : "new";
  return {
    q: sp.q ? String(sp.q).slice(0, 60) : undefined,
    valueIds: arr("v").map(Number).filter(Boolean).slice(0, 20),
    minPrice: num("min"),
    maxPrice: num("max"),
    inStock: sp.stock === "1",
    sleeve: sp.sleeve === "short" || sp.sleeve === "long" ? sp.sleeve : undefined,
    sort,
    page: Math.max(1, Number(sp.page) || 1),
    perPage: 24,
  };
}

export async function Listing({
  title,
  description,
  sp,
  categoryIds,
  collectionIds,
  collectionFilter,
  basePath,
  locale,
  onSale = false,
  empty,
  header,
}: {
  title: string;
  description?: string | null;
  sp: SP;
  categoryIds?: number[];
  /** Only products in these collections (the /collections/[slug] page). */
  collectionIds?: number[];
  /**
   * Show the collection chips ("Season: 26/27 · 25/26 …", ?collection=slug).
   * Default: on, except on collection and sale pages. The row only appears
   * when some product in this listing's scope is in an active collection.
   */
  collectionFilter?: boolean;
  basePath: string;
  locale: string;
  /** Only products in a running automatic sale (the /sale page). */
  onSale?: boolean;
  /** Message when nothing matches (default: "no products match these filters"). */
  empty?: string;
  /** Replaces the default title block (category pages pass the CategoryHeader slot). */
  header?: ReactNode;
}) {
  const t = tr(locale);
  const query = { ...parseListingParams(sp), onSale };
  const showCollections = collectionFilter ?? (!collectionIds?.length && !onSale);
  const collectionOptions = showCollections ? await getCollectionOptions(categoryIds ?? null) : [];
  const activeCollection = collectionOptions.find((c) => c.slug === String(sp.collection ?? "")) ?? null;
  const scopeCollections = activeCollection ? [activeCollection.id] : collectionIds;
  const [s, { items, total }, filters, sleeveFilter] = await Promise.all([
    getSettings(),
    listProducts({ ...query, categoryIds, collectionIds: scopeCollections }),
    getFilterOptions(categoryIds ?? null),
    // Same scope as the listing (categories, collection, search), so the row only shows when it can match.
    getSleeveFilter({ categoryIds: categoryIds ?? null, collectionIds: scopeCollections ?? null, q: query.q ?? null }),
  ]);
  const pages = Math.ceil(total / (query.perPage ?? 24));
  const selected = new Set(query.valueIds);
  const activeFilters = selected.size + (query.minPrice != null ? 1 : 0) + (query.maxPrice != null ? 1 : 0) + (query.inStock ? 1 : 0);

  const href = (page: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "page" || v == null) continue;
      (Array.isArray(v) ? v : [v]).forEach((x) => u.append(k, x));
    }
    u.set("page", String(page));
    return `${basePath}?${u}`;
  };

  /** Same listing with another chip value for `key` (null = all); page reset. */
  const chipHref = (key: "collection" | "sleeve", value: string | null) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "page" || k === key || v == null) continue;
      (Array.isArray(v) ? v : [v]).forEach((x) => u.append(k, x));
    }
    if (value) u.set(key, value);
    const qs = u.toString();
    return `/${locale}${basePath}${qs ? `?${qs}` : ""}`;
  };
  const collectionHref = (slug: string | null) => chipHref("collection", slug);
  const activeSleeve = sleeveFilter ? query.sleeve : undefined;
  const collectionLabel = byLocale(locale, s.collectionsLabelAr, s.collectionsLabelEn) || t("المجموعة", "Collection");
  const chip = "inline-flex min-h-9 shrink-0 items-center rounded-full border px-3.5 text-sm transition-colors";

  const filterForm = (
    <form id="filters" className="space-y-6" action={`/${locale}${basePath}`}>
      {query.q && <input type="hidden" name="q" value={query.q} />}
      {activeCollection && <input type="hidden" name="collection" value={activeCollection.slug} />}
      {activeSleeve && <input type="hidden" name="sleeve" value={activeSleeve} />}
      <input type="hidden" name="sort" value={query.sort} />
      {filters.map((g) => (
        <fieldset key={g.id}>
          <legend className="mb-2 text-sm font-semibold">{byLocale(locale, g.nameAr, g.nameEn)}</legend>
          <div className="flex flex-wrap gap-2">
            {g.values.map((val) => (
              <label
                key={val.id}
                data-filter-chip=""
                className="flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-white"
              >
                <input type="checkbox" name="v" value={val.id} defaultChecked={selected.has(val.id)} className="sr-only" />
                {val.colorHex && <span className="size-3.5 rounded-full border border-neutral-300" style={{ background: val.colorHex }} />}
                {byLocale(locale, val.valueAr, val.valueEn)}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t("السعر", "Price")}</legend>
        <div className="flex items-center gap-2">
          <input name="min" type="number" min={0} defaultValue={query.minPrice ?? ""} placeholder={t("من", "Min")} className="input" />
          <span>–</span>
          <input name="max" type="number" min={0} defaultValue={query.maxPrice ?? ""} placeholder={t("لـ", "Max")} className="input" />
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="stock" value="1" defaultChecked={query.inStock} className="size-4" />
        {t("المتوفر بس", "In stock only")}
      </label>
      <div className="flex gap-2">
        <button className="btn-primary flex-1">{t("تطبيق", "Apply")}</button>
        {activeFilters > 0 && (
          <a href={`/${locale}${basePath}${query.q ? `?q=${encodeURIComponent(query.q)}` : ""}`} className="btn-secondary">
            {t("مسح", "Clear")}
          </a>
        )}
      </div>
    </form>
  );

  return (
    <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6">
      {header ?? (
        <div className="mb-5">
          <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
          {description && <p className="mt-1 text-sm text-neutral-600">{description}</p>}
        </div>
      )}

      {collectionOptions.length > 0 && (
        <nav data-collection-chips="" aria-label={collectionLabel} className="-mx-3 mb-4 flex items-center gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          <span className="shrink-0 text-sm font-semibold">{collectionLabel}:</span>
          <a href={collectionHref(null)} aria-current={activeCollection ? undefined : "true"} className={`${chip} ${activeCollection ? "hover:border-primary" : "border-primary bg-primary text-white"}`}>
            {t("الكل", "All")}
          </a>
          {collectionOptions.map((c) => {
            const on = activeCollection?.id === c.id;
            return (
              <a key={c.id} href={collectionHref(on ? null : c.slug)} aria-current={on ? "true" : undefined} data-collection={c.slug} className={`${chip} ${on ? "border-primary bg-primary text-white" : "hover:border-primary"}`}>
                {byLocale(locale, c.nameAr, c.nameEn)}
              </a>
            );
          })}
        </nav>
      )}

      {/* «الكم»: only when a product in this listing has long sleeves. Short also matches products without the attribute. */}
      {sleeveFilter && (
        <nav data-sleeve-chips="" aria-label={byLocale(locale, sleeveFilter.nameAr, sleeveFilter.nameEn)} className="-mx-3 mb-4 flex items-center gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          <span className="shrink-0 text-sm font-semibold">{byLocale(locale, sleeveFilter.nameAr, sleeveFilter.nameEn)}:</span>
          <a href={chipHref("sleeve", null)} aria-current={activeSleeve ? undefined : "true"} className={`${chip} ${activeSleeve ? "hover:border-primary" : "border-primary bg-primary text-white"}`}>
            {t("الكل", "All")}
          </a>
          {(["short", "long"] as const).map((k) => {
            const on = activeSleeve === k;
            const v = sleeveFilter[k];
            return (
              <a key={k} href={chipHref("sleeve", on ? null : k)} aria-current={on ? "true" : undefined} data-sleeve={k} className={`${chip} ${on ? "border-primary bg-primary text-white" : "hover:border-primary"}`}>
                {byLocale(locale, v.valueAr, v.valueEn)}
              </a>
            );
          })}
        </nav>
      )}

      <div className="lg:grid lg:grid-cols-[240px_1fr] lg:gap-8">
        <aside className="hidden lg:block">{filterForm}</aside>

        <div>
          {/* data-* hooks let store themes (src/custom/theme.css) style the toolbar and chips without class selectors. */}
          <div data-listing-toolbar="" className="mb-4 flex items-center justify-between gap-3">
            <details className="lg:hidden">
              <summary className="btn-secondary cursor-pointer list-none">
                {t("فلترة", "Filters")}
                {activeFilters > 0 && ` (${activeFilters})`}
              </summary>
              <div className="fixed inset-x-0 bottom-0 z-50 max-h-[80vh] overflow-y-auto rounded-t-2xl border-t bg-white p-5 shadow-2xl">{filterForm}</div>
            </details>
            <span className="text-sm text-neutral-500">
              {total} {t("منتج", "products")}
            </span>
            <form action={`/${locale}${basePath}`} className="ms-auto">
              {Object.entries(sp).flatMap(([k, v]) =>
                k === "sort" || k === "page" || v == null ? [] : (Array.isArray(v) ? v : [v]).map((x, i) => <input key={`${k}${i}`} type="hidden" name={k} value={x} />),
              )}
              <AutoSubmit>
                <select name="sort" defaultValue={query.sort} className="input py-1.5 text-sm" aria-label={t("ترتيب", "Sort")}>
                  <option value="new">{t("الأحدث", "Newest")}</option>
                  <option value="best">{t("الأكثر مبيعاً", "Best selling")}</option>
                  <option value="price_asc">{t("السعر: من الأقل", "Price: low to high")}</option>
                  <option value="price_desc">{t("السعر: من الأعلى", "Price: high to low")}</option>
                </select>
              </AutoSubmit>
            </form>
          </div>

          {items.length === 0 ? (
            <p className="py-20 text-center text-neutral-500">{empty ?? t("ما لقينا منتجات بهالفلترة.", "No products match these filters.")}</p>
          ) : (
            <ProductGrid>
              {items.map((p, i) => (
                <ProductCard key={p.id} product={toCardData(p, locale, s.currencyCode, s.lowStockThreshold)} locale={locale} priority={i < 4} />
              ))}
            </ProductGrid>
          )}
          <Pagination page={query.page ?? 1} pages={pages} makeHref={href} t={t} />
        </div>
      </div>
    </div>
  );
}
