import "server-only";
import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import type { SizeChart } from "@/db/schema";
import { CACHE_VERSION, TAGS } from "./cache";
import type { SaleTag } from "./sale-badge";
import { bestSale, effectivePriceSql, getRunningSales, type SaleRule } from "./sales";

const p = schema.products;
const v = schema.productVariants;

export type ProductCard = {
  id: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  /** Regular (base) price. */
  price: string;
  /** Manual "was" price, display only. Ignored while a real sale applies. */
  compareAtPrice: string | null;
  categoryId: number | null;
  /** Base price after the best running sale (null = not in a sale). */
  salePrice: string | null;
  sale: SaleTag | null;
  isNew: boolean;
  stock: number;
  image1: string | null;
  image2: string | null;
  colors: { hex: string; nameAr: string; nameEn: string }[];
  /** Slug of the product's category, and of that category's parent (null when top level). */
  categorySlug: string | null;
  parentCategorySlug: string | null;
  /** Every attribute value that has at least one in-stock variant (sizes, colors, players…). */
  inStockValues: InStockValue[];
};

export type InStockValue = {
  attributeCode: string;
  attributeAr: string;
  attributeEn: string;
  id: number;
  valueAr: string;
  valueEn: string;
  colorHex: string | null;
};

export type CategoryNode = {
  id: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  imageUrl: string | null;
  accentColor: string | null;
  parentId: number | null;
  /** Published products in this category and its active sub-categories. */
  productCount: number;
  children: CategoryNode[];
};

/* ───────────── Categories ───────────── */

/** Published products of the outer `categories` row, including its active sub-categories (correlated). */
function publishedProductsOfCategory(select: SQL): SQL {
  const c = qcol(schema.categories);
  return sql`(select ${select} from ${p} pp
    where pp.status = 'active'
      and (pp.category_id = ${c}
        or pp.category_id in (select ch.id from ${schema.categories} ch where ch.parent_id = ${c} and ch.is_active)))`;
}

/**
 * Storefront visibility of a category row (outer query on `categories`):
 * active, and at least one published (active) product in it or in one of its
 * active sub-categories. Empty categories are hidden from the store; the admin
 * panel doesn't use this and still lists everything. `isActive` stays the
 * manual hide switch.
 */
export function categoryIsVisible(): SQL {
  return sql`(${schema.categories.isActive} and exists ${publishedProductsOfCategory(sql`1`)})`;
}

export const getCategoryTree = unstable_cache(
  async (): Promise<CategoryNode[]> => {
    const rows = await db
      .select({
        id: schema.categories.id,
        slug: schema.categories.slug,
        nameAr: schema.categories.nameAr,
        nameEn: schema.categories.nameEn,
        imageUrl: schema.categories.imageUrl,
        accentColor: schema.categories.accentColor,
        parentId: schema.categories.parentId,
        productCount: sql<number>`${publishedProductsOfCategory(sql`count(*)::int`)}`,
      })
      .from(schema.categories)
      .where(categoryIsVisible())
      .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id));
    const nodes = rows.map((r) => ({ ...r, productCount: Number(r.productCount), children: [] as CategoryNode[] }));
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const roots: CategoryNode[] = [];
    for (const n of nodes) {
      const parent = n.parentId ? byId.get(n.parentId) : undefined;
      if (parent) parent.children.push(n);
      else roots.push(n);
    }
    return roots;
  },
  ["category-tree-v2", CACHE_VERSION],
  { tags: [TAGS.catalog], revalidate: 3600 },
);

export const getCategory = unstable_cache(
  async (slug: string) => {
    const c = await db.query.categories.findFirst({
      where: and(eq(schema.categories.slug, slug), categoryIsVisible()),
    });
    if (!c) return null;
    const children = await db
      .select({ id: schema.categories.id })
      .from(schema.categories)
      .where(and(eq(schema.categories.parentId, c.id), categoryIsVisible()));
    const parent = c.parentId
      ? await db.query.categories.findFirst({
          where: eq(schema.categories.id, c.parentId),
          columns: { id: true, slug: true, nameAr: true, nameEn: true },
        })
      : undefined;
    const ids = [c.id, ...children.map((x) => x.id)];
    const [count] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(p)
      .where(and(eq(p.status, "active"), inArray(p.categoryId, ids)));
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { createdAt, updatedAt, ...rest } = c;
    return { ...rest, parent: parent ?? null, ids, productCount: Number(count?.n ?? 0) };
  },
  ["category-v2", CACHE_VERSION],
  { tags: [TAGS.catalog], revalidate: 3600 },
);

/* ───────────── Product lists ───────────── */

export type ProductQuery = {
  categoryIds?: number[];
  q?: string;
  valueIds?: number[]; // size/color filter
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  sort?: "new" | "price_asc" | "price_desc" | "best";
  featured?: boolean;
  /** Only these products (published ones), returned in this order. */
  ids?: number[];
  onSale?: boolean;
  excludeId?: number;
  page?: number;
  perPage?: number;
};

const cardFields = {
  id: p.id,
  slug: p.slug,
  nameAr: p.nameAr,
  nameEn: p.nameEn,
  price: p.price,
  compareAtPrice: p.compareAtPrice,
  categoryId: p.categoryId,
  isNew: sql<boolean>`(${p.createdAt} > now() - interval '14 days')`,
  stock: sql<number>`(select coalesce(sum(vv.stock_quantity),0)::int from ${v} vv where vv.product_id = ${qcol(p)} and vv.is_active)`,
  image1: sql<string | null>`(select url from ${schema.productImages} i where i.product_id = ${qcol(p)} order by i.sort_order, i.id limit 1)`,
  image2: sql<string | null>`(select url from ${schema.productImages} i where i.product_id = ${qcol(p)} order by i.sort_order, i.id offset 1 limit 1)`,
  colors: sql<{ hex: string; nameAr: string; nameEn: string }[]>`coalesce((
    select json_agg(distinct jsonb_build_object('hex', av.color_hex, 'nameAr', av.value_ar, 'nameEn', av.value_en))
    from ${v} vv
    join ${schema.variantAttributeValues} vav on vav.variant_id = vv.id
    join ${schema.attributeValues} av on av.id = vav.attribute_value_id
    where vv.product_id = ${qcol(p)} and vv.is_active and av.color_hex is not null
  ), '[]'::json)`,
  categorySlug: sql<string | null>`(select c.slug from ${schema.categories} c where c.id = ${qcol(p, "category_id")})`,
  parentCategorySlug: sql<string | null>`(select pc.slug from ${schema.categories} c join ${schema.categories} pc on pc.id = c.parent_id where c.id = ${qcol(p, "category_id")})`,
  inStockValues: sql<InStockValue[]>`coalesce((
    select json_agg(json_build_object('attributeCode', x.code, 'attributeAr', x.attr_ar, 'attributeEn', x.attr_en, 'id', x.id, 'valueAr', x.value_ar, 'valueEn', x.value_en, 'colorHex', x.color_hex) order by x.asort, x.vsort, x.id)
    from (
      select distinct a.code, a.name_ar attr_ar, a.name_en attr_en, a.sort_order asort, av.id, av.value_ar, av.value_en, av.color_hex, av.sort_order vsort
      from ${v} vv
      join ${schema.variantAttributeValues} vav on vav.variant_id = vv.id
      join ${schema.attributeValues} av on av.id = vav.attribute_value_id
      join ${schema.attributes} a on a.id = av.attribute_id
      where vv.product_id = ${qcol(p)} and vv.is_active and vv.stock_quantity > 0
    ) x
  ), '[]'::json)`,
};

/** Card with the best running sale applied (same rule as the SQL price). */
export function withSale<T extends { id: number; categoryId: number | null; price: string }>(item: T, rules: SaleRule[]) {
  const best = bestSale(rules, item.id, item.categoryId, Number(item.price));
  return { ...item, salePrice: best ? best.price.toFixed(2) : null, sale: best?.sale ?? null };
}

/**
 * `rules` = the sales running now. It is part of the cache key, so the moment
 * a sale starts or ends the listing is recomputed (never served stale).
 */
async function _listProducts(query: ProductQuery, rules: SaleRule[]): Promise<{ items: ProductCard[]; total: number }> {
  const perPage = Math.min(60, query.perPage ?? 24);
  const page = Math.max(1, query.page ?? 1);
  const where: SQL[] = [eq(p.status, "active")];
  // Price after sales: used for the sale filter, the price filter and price sorting.
  const price = effectivePriceSql(rules, p.price, p.id, p.categoryId);

  if (query.categoryIds?.length) where.push(inArray(p.categoryId, query.categoryIds));
  if (query.featured) where.push(eq(p.isFeatured, true));
  if (query.ids) where.push(query.ids.length ? inArray(p.id, query.ids) : sql`false`);
  // Only real sales count; a manual compareAtPrice is display-only.
  if (query.onSale) where.push(rules.length ? sql`${price} < ${p.price}` : sql`false`);
  if (query.excludeId) where.push(sql`${p.id} <> ${query.excludeId}`);
  if (query.minPrice != null) where.push(sql`${price} >= ${query.minPrice}`);
  if (query.maxPrice != null) where.push(sql`${price} <= ${query.maxPrice}`);
  if (query.q) {
    const like = `%${query.q}%`;
    where.push(
      sql`(${p.nameAr} ilike ${like} or ${p.nameEn} ilike ${like} or exists (select 1 from ${v} vv where vv.product_id = ${qcol(p)} and vv.sku ilike ${like}))`,
    );
  }
  if (query.inStock) {
    where.push(sql`exists (select 1 from ${v} vv where vv.product_id = ${qcol(p)} and vv.is_active and vv.stock_quantity > 0)`);
  }
  if (query.valueIds?.length) {
    // Group selected values by attribute: (size M or L) AND (color black) on the SAME variant.
    const vals = await db
      .select({ id: schema.attributeValues.id, attributeId: schema.attributeValues.attributeId })
      .from(schema.attributeValues)
      .where(inArray(schema.attributeValues.id, query.valueIds));
    const groups = new Map<number, number[]>();
    for (const x of vals) groups.set(x.attributeId, [...(groups.get(x.attributeId) ?? []), x.id]);
    const conds = [...groups.values()].map(
      (ids) =>
        sql`exists (select 1 from ${schema.variantAttributeValues} vav where vav.variant_id = vv.id and vav.attribute_value_id in (${sql.join(
          ids.map((i) => sql`${i}`),
          sql`, `,
        )}))`,
    );
    if (conds.length) {
      where.push(
        sql`exists (select 1 from ${v} vv where vv.product_id = ${qcol(p)} and vv.is_active ${
          query.inStock ? sql`and vv.stock_quantity > 0` : sql``
        } and ${sql.join(conds, sql` and `)})`,
      );
    }
  }

  const order =
    query.sort === "price_asc"
      ? [asc(price), desc(p.id)]
      : query.sort === "price_desc"
        ? [desc(price), desc(p.id)]
        : query.sort === "best"
          ? [desc(p.salesCount), desc(p.id)]
          : [desc(p.createdAt), desc(p.id)];

  const cond = and(...where);
  const [items, [{ total }]] = await Promise.all([
    db
      .select(cardFields)
      .from(p)
      .where(cond)
      .orderBy(...order)
      .limit(perPage)
      .offset((page - 1) * perPage),
    db.select({ total: sql<number>`count(*)::int` }).from(p).where(cond),
  ]);
  const out = items.map((i) => withSale({ ...i, colors: (i.colors ?? []).filter((c) => c.hex), inStockValues: i.inStockValues ?? [] }, rules));
  // Hand-picked lists keep the admin's order.
  if (query.ids?.length) {
    const pos = new Map(query.ids.map((id, n) => [id, n]));
    out.sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
  }
  return { items: out, total };
}

const cachedListProducts = unstable_cache(_listProducts, ["list-products", CACHE_VERSION], { tags: [TAGS.catalog], revalidate: 600 });

export async function listProducts(query: ProductQuery) {
  return cachedListProducts(query, await getRunningSales());
}

/** Sizes & colors available in a set of categories (for the filter sidebar). */
export const getFilterOptions = unstable_cache(
  async (categoryIds: number[] | null) => {
    const rows = await db
      .selectDistinct({
        id: schema.attributeValues.id,
        valueAr: schema.attributeValues.valueAr,
        valueEn: schema.attributeValues.valueEn,
        colorHex: schema.attributeValues.colorHex,
        sortOrder: schema.attributeValues.sortOrder,
        attributeId: schema.attributes.id,
        attrAr: schema.attributes.nameAr,
        attrEn: schema.attributes.nameEn,
        attrSort: schema.attributes.sortOrder,
        type: schema.attributes.type,
      })
      .from(schema.attributeValues)
      .innerJoin(schema.attributes, eq(schema.attributes.id, schema.attributeValues.attributeId))
      .innerJoin(schema.variantAttributeValues, eq(schema.variantAttributeValues.attributeValueId, schema.attributeValues.id))
      .innerJoin(v, eq(v.id, schema.variantAttributeValues.variantId))
      .innerJoin(p, eq(p.id, v.productId))
      .where(and(eq(p.status, "active"), eq(v.isActive, true), categoryIds?.length ? inArray(p.categoryId, categoryIds) : undefined));
    const groups = new Map<number, { id: number; nameAr: string; nameEn: string; type: string; sort: number; values: typeof rows }>();
    for (const r of rows) {
      const g = groups.get(r.attributeId) ?? { id: r.attributeId, nameAr: r.attrAr, nameEn: r.attrEn, type: r.type, sort: r.attrSort, values: [] };
      g.values.push(r);
      groups.set(r.attributeId, g);
    }
    return [...groups.values()]
      .sort((a, b) => a.sort - b.sort)
      .map((g) => ({ ...g, values: g.values.sort((a, b) => a.sortOrder - b.sortOrder) }));
  },
  ["filter-options", CACHE_VERSION],
  { tags: [TAGS.catalog], revalidate: 3600 },
);

/* ───────────── Product page ───────────── */

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProduct>>>;

async function _getProduct(slug: string) {
  const product = await db.query.products.findFirst({
    where: and(eq(p.slug, slug), eq(p.status, "active")),
    columns: { createdAt: false, updatedAt: false, costPrice: false },
    with: {
      category: { columns: { id: true, slug: true, nameAr: true, nameEn: true, sizeChart: true, parentId: true } },
      images: { orderBy: (i, { asc }) => [asc(i.sortOrder), asc(i.id)], columns: { id: true, url: true, attributeValueId: true, altAr: true, altEn: true } },
      variants: {
        where: (vv, { eq }) => eq(vv.isActive, true),
        columns: { id: true, sku: true, price: true, stockQuantity: true },
        with: { options: { columns: { attributeValueId: true } } },
      },
    },
  });
  if (!product) return null;

  // Size chart: the product's category, or its parent's.
  let sizeChart: SizeChart | null = product.category?.sizeChart ?? null;
  if (!sizeChart?.rows?.length && product.category?.parentId) {
    const parent = await db.query.categories.findFirst({ where: eq(schema.categories.id, product.category.parentId), columns: { sizeChart: true } });
    sizeChart = parent?.sizeChart ?? null;
  }

  const valueIds = [...new Set(product.variants.flatMap((x) => x.options.map((o) => o.attributeValueId)))];
  const values = valueIds.length
    ? await db.query.attributeValues.findMany({ where: inArray(schema.attributeValues.id, valueIds), with: { attribute: true } })
    : [];
  const attrs = new Map<number, { id: number; code: string; nameAr: string; nameEn: string; type: string; sort: number; values: { id: number; valueAr: string; valueEn: string; colorHex: string | null; sort: number }[] }>();
  for (const val of values) {
    const a = attrs.get(val.attributeId) ?? {
      id: val.attribute.id,
      code: val.attribute.code,
      nameAr: val.attribute.nameAr,
      nameEn: val.attribute.nameEn,
      type: val.attribute.type,
      sort: val.attribute.sortOrder,
      values: [],
    };
    a.values.push({ id: val.id, valueAr: val.valueAr, valueEn: val.valueEn, colorHex: val.colorHex, sort: val.sortOrder });
    attrs.set(val.attributeId, a);
  }
  const attributes = [...attrs.values()]
    .sort((a, b) => a.sort - b.sort)
    .map((a) => ({ ...a, values: a.values.sort((x, y) => x.sort - y.sort) }));

  return {
    ...product,
    sizeChart,
    attributes,
    variants: product.variants.map((x) => ({ id: x.id, sku: x.sku, price: x.price ?? product.price, stock: x.stockQuantity, valueIds: x.options.map((o) => o.attributeValueId) })),
  };
}

const cachedProduct = unstable_cache(_getProduct, ["product", CACHE_VERSION], { tags: [TAGS.catalog], revalidate: 600 });

/** Product page data with the running sales applied per variant (at request time, on top of the cache). */
export async function getProduct(slug: string) {
  const [product, rules] = await Promise.all([cachedProduct(slug), getRunningSales()]);
  if (!product) return null;
  const base = bestSale(rules, product.id, product.categoryId, Number(product.price));
  return {
    ...product,
    salePrice: base ? base.price.toFixed(2) : null,
    sale: base?.sale ?? null,
    variants: product.variants.map((x) => {
      const best = bestSale(rules, product.id, product.categoryId, Number(x.price));
      return { ...x, salePrice: best ? best.price.toFixed(2) : null, sale: best?.sale ?? null };
    }),
  };
}

/* ───────────── Content ───────────── */

export const getActiveBanners = unstable_cache(
  async () =>
    db
      .select({
        id: schema.banners.id,
        titleAr: schema.banners.titleAr,
        titleEn: schema.banners.titleEn,
        subtitleAr: schema.banners.subtitleAr,
        subtitleEn: schema.banners.subtitleEn,
        imageDesktop: schema.banners.imageDesktop,
        imageMobile: schema.banners.imageMobile,
        linkUrl: schema.banners.linkUrl,
      })
      .from(schema.banners)
      .where(
        and(
          eq(schema.banners.isActive, true),
          sql`(${schema.banners.startsAt} is null or ${schema.banners.startsAt} <= now())`,
          sql`(${schema.banners.endsAt} is null or ${schema.banners.endsAt} > now())`,
        ),
      )
      .orderBy(asc(schema.banners.sortOrder), asc(schema.banners.id)),
  ["banners", CACHE_VERSION],
  { tags: [TAGS.content], revalidate: 300 },
);

export const getFooterPages = unstable_cache(
  async () =>
    db
      .select({ slug: schema.pages.slug, titleAr: schema.pages.titleAr, titleEn: schema.pages.titleEn })
      .from(schema.pages)
      .where(and(eq(schema.pages.isActive, true), eq(schema.pages.showInFooter, true)))
      .orderBy(asc(schema.pages.sortOrder)),
  ["footer-pages", CACHE_VERSION],
  { tags: [TAGS.content], revalidate: 3600 },
);

export const getPage = unstable_cache(
  async (slug: string) => {
    const pg = await db.query.pages.findFirst({ where: and(eq(schema.pages.slug, slug), eq(schema.pages.isActive, true)) });
    if (!pg) return null;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { createdAt, updatedAt, ...rest } = pg;
    return rest;
  },
  ["page", CACHE_VERSION],
  { tags: [TAGS.content], revalidate: 3600 },
);

export const getShippingZones = unstable_cache(
  async () =>
    db
      .select({
        id: schema.shippingZones.id,
        nameAr: schema.shippingZones.nameAr,
        nameEn: schema.shippingZones.nameEn,
        price: schema.shippingZones.price,
        freeShippingThreshold: schema.shippingZones.freeShippingThreshold,
        estimatedDaysMin: schema.shippingZones.estimatedDaysMin,
        estimatedDaysMax: schema.shippingZones.estimatedDaysMax,
      })
      .from(schema.shippingZones)
      .where(eq(schema.shippingZones.isActive, true))
      .orderBy(asc(schema.shippingZones.sortOrder), asc(schema.shippingZones.id)),
  ["zones", CACHE_VERSION],
  { tags: [TAGS.zones], revalidate: 3600 },
);

export type Zone = Awaited<ReturnType<typeof getShippingZones>>[number];
