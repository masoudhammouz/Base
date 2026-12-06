import "server-only";
import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import type { SizeChart } from "@/db/schema";
import { CACHE_VERSION, TAGS } from "./cache";
import type { SaleTag } from "./sale-badge";
import { bestSale, effectivePriceSql, getRunningSales, type SaleRule } from "./sales";
import { SLEEVE_ATTR } from "./sleeve";
import { loadSleeve } from "./sleeve-db";

const p = schema.products;
const v = schema.productVariants;

export type ProductCard = {
  id: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  /** Optional Hebrew name (/he; empty → Arabic). */
  nameHe: string | null;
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
  /** Active collections the product is in (seasons, drops…), in collection order. */
  collections: CollectionTag[];
  /** A long-sleeve variant is in stock (sleeve attribute, see lib/sleeve.ts). */
  longSleeveInStock: boolean;
};

/** A collection as shown on cards, product pages and filter chips. */
export type CollectionTag = { id: number; slug: string; nameAr: string; nameEn: string; accentColor: string | null };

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
  /** Optional Hebrew name (/he; empty → Arabic). */
  nameHe: string | null;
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
        nameHe: schema.categories.nameHe,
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
          columns: { id: true, slug: true, nameAr: true, nameEn: true, nameHe: true },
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

/* ───────────── Collections ───────────── */

const col = schema.collections;
const pc = schema.productCollections;

/** Published products of the outer `collections` row (correlated). */
function publishedProductsOfCollection(select: SQL): SQL {
  return sql`(select ${select} from ${pc} xpc join ${p} pp on pp.id = xpc.product_id
    where xpc.collection_id = ${qcol(col)} and pp.status = 'active')`;
}

/** Storefront visibility of a collection row: active and not empty (same rule as categories). */
export function collectionIsVisible(): SQL {
  return sql`(${col.isActive} and exists ${publishedProductsOfCollection(sql`1`)})`;
}

export type CollectionNode = CollectionTag & { imageUrl: string | null; productCount: number };

/** Visible collections, in admin order, with their published product count. */
export const getCollections = unstable_cache(
  async (): Promise<CollectionNode[]> => {
    const rows = await db
      .select({
        id: col.id,
        slug: col.slug,
        nameAr: col.nameAr,
        nameEn: col.nameEn,
        accentColor: col.accentColor,
        imageUrl: col.imageUrl,
        productCount: sql<number>`${publishedProductsOfCollection(sql`count(*)::int`)}`,
      })
      .from(col)
      .where(collectionIsVisible())
      .orderBy(asc(col.sortOrder), asc(col.id));
    return rows.map((r) => ({ ...r, productCount: Number(r.productCount) }));
  },
  ["collections", CACHE_VERSION],
  { tags: [TAGS.catalog], revalidate: 3600 },
);

export const getCollection = unstable_cache(
  async (slug: string) => {
    const [c] = await db
      .select({
        id: col.id,
        slug: col.slug,
        nameAr: col.nameAr,
        nameEn: col.nameEn,
        descriptionAr: col.descriptionAr,
        descriptionEn: col.descriptionEn,
        imageUrl: col.imageUrl,
        accentColor: col.accentColor,
        productCount: sql<number>`${publishedProductsOfCollection(sql`count(*)::int`)}`,
      })
      .from(col)
      .where(and(eq(col.slug, slug), collectionIsVisible()));
    return c ? { ...c, productCount: Number(c.productCount) } : null;
  },
  ["collection", CACHE_VERSION],
  { tags: [TAGS.catalog], revalidate: 3600 },
);

/**
 * Visible collections that have at least one published product in a listing
 * scope (all products, or some categories): the listing's "Season" chips.
 * Empty array → the listing shows no chips at all.
 */
export const getCollectionOptions = unstable_cache(
  async (categoryIds: number[] | null): Promise<CollectionTag[]> => {
    return db
      .select({ id: col.id, slug: col.slug, nameAr: col.nameAr, nameEn: col.nameEn, accentColor: col.accentColor })
      .from(col)
      .where(
        and(
          eq(col.isActive, true),
          sql`exists (select 1 from ${pc} xpc join ${p} pp on pp.id = xpc.product_id
            where xpc.collection_id = ${qcol(col)} and pp.status = 'active'
            ${categoryIds?.length ? sql`and pp.category_id in (${sql.join(categoryIds.map((i) => sql`${i}`), sql`, `)})` : sql``})`,
        ),
      )
      .orderBy(asc(col.sortOrder), asc(col.id));
  },
  ["collection-options", CACHE_VERSION],
  { tags: [TAGS.catalog], revalidate: 3600 },
);

/** Active collections of the outer `products` row, as JSON (cards and product pages). */
const productCollectionsJson = sql<CollectionTag[]>`coalesce((
  select json_agg(json_build_object('id', cc.id, 'slug', cc.slug, 'nameAr', cc.name_ar, 'nameEn', cc.name_en, 'accentColor', cc.accent_color) order by cc.sort_order, cc.id)
  from ${pc} xpc join ${col} cc on cc.id = xpc.collection_id
  where xpc.product_id = ${qcol(p)} and cc.is_active
), '[]'::json)`;

/* ───────────── Product lists ───────────── */

export type ProductQuery = {
  categoryIds?: number[];
  /** Products in any of these collections. */
  collectionIds?: number[];
  q?: string;
  valueIds?: number[]; // size/color filter
  /** Sleeve filter; "short" also matches variants without a sleeve value. */
  sleeve?: "short" | "long";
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
  nameHe: p.nameHe,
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
  collections: productCollectionsJson,
  // Long sleeve = any sleeve value except the first (short, the default).
  longSleeveInStock: sql<boolean>`exists (
    select 1 from ${v} vv
    join ${schema.variantAttributeValues} vav on vav.variant_id = vv.id
    join ${schema.attributeValues} av on av.id = vav.attribute_value_id
    join ${schema.attributes} a on a.id = av.attribute_id
    where vv.product_id = ${qcol(p)} and vv.is_active and vv.stock_quantity > 0 and a.code = ${SLEEVE_ATTR}
      and av.id <> (select av2.id from ${schema.attributeValues} av2 where av2.attribute_id = a.id order by av2.sort_order, av2.id limit 1)
  )`,
};

/** Search text: product name (ar/en) or a variant SKU. */
function productSearchSql(q: string): SQL {
  const like = `%${q}%`;
  return sql`(${p.nameAr} ilike ${like} or ${p.nameEn} ilike ${like} or ${p.nameHe} ilike ${like} or exists (select 1 from ${v} vv where vv.product_id = ${qcol(p)} and vv.sku ilike ${like}))`;
}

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
  if (query.collectionIds?.length) {
    where.push(sql`exists (select 1 from ${pc} xpc where xpc.product_id = ${qcol(p)} and xpc.collection_id in (${sql.join(
      query.collectionIds.map((i) => sql`${i}`),
      sql`, `,
    )}))`);
  }
  if (query.featured) where.push(eq(p.isFeatured, true));
  if (query.ids) where.push(query.ids.length ? inArray(p.id, query.ids) : sql`false`);
  // Only real sales count; a manual compareAtPrice is display-only.
  if (query.onSale) where.push(rules.length ? sql`${price} < ${p.price}` : sql`false`);
  if (query.excludeId) where.push(sql`${p.id} <> ${query.excludeId}`);
  if (query.minPrice != null) where.push(sql`${price} >= ${query.minPrice}`);
  if (query.maxPrice != null) where.push(sql`${price} <= ${query.maxPrice}`);
  if (query.q) where.push(productSearchSql(query.q));
  if (query.inStock) {
    where.push(sql`exists (select 1 from ${v} vv where vv.product_id = ${qcol(p)} and vv.is_active and vv.stock_quantity > 0)`);
  }
  const sleeve = query.sleeve ? await loadSleeve() : null;
  if (query.valueIds?.length || sleeve) {
    // Group selected values by attribute: (size M or L) AND (color black) on the SAME variant.
    const vals = query.valueIds?.length
      ? await db
          .select({ id: schema.attributeValues.id, attributeId: schema.attributeValues.attributeId })
          .from(schema.attributeValues)
          .where(inArray(schema.attributeValues.id, query.valueIds))
      : [];
    const groups = new Map<number, number[]>();
    for (const x of vals) groups.set(x.attributeId, [...(groups.get(x.attributeId) ?? []), x.id]);
    const has = (ids: number[]) =>
      sql`exists (select 1 from ${schema.variantAttributeValues} vav where vav.variant_id = vv.id and vav.attribute_value_id in (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `,
      )}))`;
    const conds = [...groups.values()].map(has);
    if (sleeve) {
      const longIds = sleeve.long.map((l) => l.id);
      // Short sleeve is the default: a variant without any sleeve value counts as short.
      conds.push(query.sleeve === "long" ? has(longIds) : sql`not ${has(longIds)}`);
    }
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
  const out = items.map((i) =>
    withSale({ ...i, colors: (i.colors ?? []).filter((c) => c.hex), inStockValues: i.inStockValues ?? [], collections: i.collections ?? [], longSleeveInStock: !!i.longSleeveInStock }, rules),
  );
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
      .where(
        and(
          eq(p.status, "active"),
          eq(v.isActive, true),
          categoryIds?.length ? inArray(p.categoryId, categoryIds) : undefined,
          sql`${schema.attributes.code} <> ${SLEEVE_ATTR}`, // own chip row: getSleeveFilter()
        ),
      );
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

/**
 * The «الكم» chip row: the sleeve attribute's labels, only when some active
 * product in THIS listing has an active long-sleeve variant. The listing's
 * scope: categories, collections (product in any), search text (as listProducts).
 */
export const getSleeveFilter = unstable_cache(
  async (scope: { categoryIds?: number[] | null; collectionIds?: number[] | null; q?: string | null }) => {
    const { categoryIds, collectionIds, q } = scope;
    const sleeve = await loadSleeve();
    if (!sleeve) return null;
    const [row] = await db
      .select({ x: sql`1` })
      .from(v)
      .innerJoin(p, eq(p.id, v.productId))
      .innerJoin(schema.variantAttributeValues, eq(schema.variantAttributeValues.variantId, v.id))
      .where(
        and(
          eq(p.status, "active"),
          eq(v.isActive, true),
          inArray(
            schema.variantAttributeValues.attributeValueId,
            sleeve.long.map((l) => l.id),
          ),
          categoryIds?.length ? inArray(p.categoryId, categoryIds) : undefined,
          collectionIds?.length
            ? sql`exists (select 1 from ${pc} xpc where xpc.product_id = ${qcol(p)} and xpc.collection_id in (${sql.join(
                collectionIds.map((i) => sql`${i}`),
                sql`, `,
              )}))`
            : undefined,
          q ? productSearchSql(q) : undefined,
        ),
      )
      .limit(1);
    if (!row) return null;
    const l = sleeve.long[0];
    return {
      nameAr: sleeve.nameAr,
      nameEn: sleeve.nameEn,
      short: { valueAr: sleeve.short.valueAr, valueEn: sleeve.short.valueEn },
      long: { valueAr: l.valueAr, valueEn: l.valueEn },
    };
  },
  ["sleeve-filter", CACHE_VERSION],
  { tags: [TAGS.catalog], revalidate: 3600 },
);

/* ───────────── Product page ───────────── */

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProduct>>>;

async function _getProduct(slug: string) {
  const product = await db.query.products.findFirst({
    where: and(eq(p.slug, slug), eq(p.status, "active")),
    columns: { createdAt: false, updatedAt: false, costPrice: false },
    with: {
      category: { columns: { id: true, slug: true, nameAr: true, nameEn: true, nameHe: true, sizeChart: true, parentId: true } },
      images: { orderBy: (i, { asc }) => [asc(i.sortOrder), asc(i.id)], columns: { id: true, url: true, attributeValueId: true, altAr: true, altEn: true } },
      variants: {
        where: (vv, { eq }) => eq(vv.isActive, true),
        columns: { id: true, sku: true, price: true, stockQuantity: true },
        with: { options: { columns: { attributeValueId: true } } },
      },
    },
  });
  if (!product) return null;

  // Size chart lookup: the product's own chart, else its category's, else the parent category's.
  const hasRows = (c: SizeChart | null | undefined): c is SizeChart => !!c?.rows?.length;
  let sizeChart: SizeChart | null = hasRows(product.sizeChart) ? product.sizeChart : hasRows(product.category?.sizeChart) ? product.category!.sizeChart : null;
  if (!sizeChart && product.category?.parentId) {
    const parent = await db.query.categories.findFirst({ where: eq(schema.categories.id, product.category.parentId), columns: { sizeChart: true } });
    sizeChart = hasRows(parent?.sizeChart) ? parent!.sizeChart : null;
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
  const [{ collections }] = await db.select({ collections: productCollectionsJson }).from(p).where(eq(p.id, product.id));

  let attributes = [...attrs.values()]
    .sort((a, b) => a.sort - b.sort)
    .map((a) => ({ ...a, values: a.values.sort((x, y) => x.sort - y.sort) }));
  let variants = product.variants.map((x) => ({ id: x.id, sku: x.sku, price: x.price ?? product.price, stock: x.stockQuantity, valueIds: x.options.map((o) => o.attributeValueId) }));
  /** Values selected when the page opens (short sleeve). */
  const preselect: number[] = [];

  // Sleeve: short is the default. The choice only shows when the product has long
  // sleeves too; then a variant without a sleeve value counts as short.
  const sleeveAttr = attributes.find((a) => a.code === SLEEVE_ATTR);
  if (sleeveAttr) {
    const sleeve = await loadSleeve();
    const longIds = new Set(sleeve?.long.map((l) => l.id) ?? []);
    const sleeveIds = new Set(sleeveAttr.values.map((x) => x.id));
    if (!sleeve || !sleeveAttr.values.some((x) => longIds.has(x.id))) {
      attributes = attributes.filter((a) => a !== sleeveAttr);
      variants = variants.map((x) => ({ ...x, valueIds: x.valueIds.filter((id) => !sleeveIds.has(id)) }));
    } else {
      const s = sleeve.short;
      if (!sleeveIds.has(s.id)) sleeveAttr.values.unshift({ id: s.id, valueAr: s.valueAr, valueEn: s.valueEn, colorHex: s.colorHex, sort: s.sortOrder });
      variants = variants.map((x) => (x.valueIds.some((id) => sleeveIds.has(id)) ? x : { ...x, valueIds: [...x.valueIds, s.id] }));
      preselect.push(s.id);
    }
  }

  return {
    ...product,
    sizeChart,
    attributes,
    collections: collections ?? [],
    variants,
    preselect,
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
      const best = bestSale(rules, product.id, product.categoryId, Number(x.price), x.valueIds);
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
