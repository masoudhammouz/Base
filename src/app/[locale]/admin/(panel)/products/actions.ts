"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { adminAction, UserError, zf } from "@/lib/action";
import { AuthError, requireUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { moveStock } from "@/lib/inventory";
import { replaceProductCollections } from "@/lib/collections";
import { parseSizeChart } from "@/lib/size-chart";
import { formDataObject, slugify } from "@/lib/utils";
import { insertVariant } from "@/lib/variants-db";
import { addLongSleeve, removeLongSleeve } from "@/lib/sleeve-db";
import type { ActionState } from "@/lib/action-types";
import { tr } from "@/lib/t";

const ProductSchema = z.object({
  id: zf.optionalInt,
  locale: z.enum(["ar", "en"]),
  nameAr: zf.required(200),
  nameEn: zf.required(200),
  slug: zf.text(200),
  categoryId: zf.optionalInt,
  descriptionAr: zf.optional(5000),
  descriptionEn: zf.optional(5000),
  // Optional Hebrew (storefront /he); absent from the form → left as is.
  nameHe: zf.optional(200).optional(),
  descriptionHe: zf.optional(5000).optional(),
  price: zf.money,
  compareAtPrice: zf.optionalMoney,
  costPrice: zf.optionalMoney,
  status: z.enum(["draft", "active", "archived"]),
  isFeatured: zf.bool,
  modelInfoAr: zf.optional(200),
  modelInfoEn: zf.optional(200),
  videoUrl: zf.url,
});

async function uniqueSlug(base: string, exceptId?: number | null) {
  let slug = base;
  for (let i = 2; i < 100; i++) {
    const clash = await db.query.products.findFirst({ where: eq(schema.products.slug, slug), columns: { id: true } });
    if (!clash || clash.id === exceptId) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}

export const saveProduct = adminAction("admin", ProductSchema, async (d, _user, fd) => {
  const { id, locale, ...rest } = d;
  if (rest.compareAtPrice && Number(rest.compareAtPrice) <= Number(rest.price)) {
    throw new UserError("السعر قبل الخصم لازم يكون أعلى من السعر / Compare-at price must be higher than price");
  }
  const slug = await uniqueSlug(slugify(rest.slug || rest.nameEn || rest.nameAr) || `product-${Date.now()}`, id);
  const values = { ...rest, slug };

  // The collections picker is only on the form when collections exist (marker field).
  const collectionIds = fd.has("collectionsField") ? fd.getAll("collectionIds").map(Number) : null;

  let productId = id;
  await db.transaction(async (tx) => {
    if (productId) {
      await tx.update(schema.products).set(values).where(eq(schema.products.id, productId));
    } else {
      const [row] = await tx.insert(schema.products).values(values).returning({ id: schema.products.id });
      productId = row.id;
    }
    if (collectionIds) await replaceProductCollections(tx, productId!, collectionIds);
  });
  invalidate("catalog");
  if (!id) redirect(`/${locale}/admin/products/${productId}?created=1`);
  revalidatePath(`/${locale}/admin/products/${productId}`);
});

/** Cartesian product of the selected values of each attribute. */
function combinations(groups: number[][]): number[][] {
  return groups.reduce<number[][]>((acc, g) => acc.flatMap((a) => g.map((v) => [...a, v])), [[]]);
}

export async function generateVariants(fd: FormData) {
  const user = await requireUser("admin");
  const productId = Number(fd.get("productId"));
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const initialStock = Math.max(0, Math.min(100000, Number(fd.get("initialStock") || 0) | 0));

  const selected = fd.getAll("value").map(Number).filter(Boolean);
  if (!selected.length) redirect(`/${locale}/admin/products/${productId}?error=no-values#variants`);

  const values = await db.query.attributeValues.findMany({
    where: inArray(schema.attributeValues.id, selected),
    with: { attribute: true },
  });
  // Group by attribute, ordered by attribute sortOrder.
  const byAttr = new Map<number, typeof values>();
  for (const v of values.sort((a, b) => a.attribute.sortOrder - b.attribute.sortOrder || a.sortOrder - b.sortOrder)) {
    byAttr.set(v.attributeId, [...(byAttr.get(v.attributeId) ?? []), v]);
  }
  const combos = combinations([...byAttr.values()].map((g) => g.map((v) => v.id)));
  const valueById = new Map(values.map((v) => [v.id, v]));

  const product = await db.query.products.findFirst({
    where: eq(schema.products.id, productId),
    with: { variants: { with: { options: true } } },
  });
  if (!product) redirect(`/${locale}/admin/products`);

  const existing = new Set(product.variants.map((v) => v.options.map((o) => o.attributeValueId).sort().join(",")));

  await db.transaction(async (tx) => {
    for (const combo of combos) {
      const key = [...combo].sort().join(",");
      if (existing.has(key)) continue;
      const variantId = await insertVariant(tx, productId, combo.map((id) => valueById.get(id)!));
      if (initialStock > 0) {
        await moveStock(tx, {
          variantId,
          delta: initialStock,
          type: "adjustment",
          note: "رصيد أولي / Opening stock",
          unitCost: product.costPrice,
          userId: user.id,
        });
      }
    }
  });
  invalidate("catalog");
  revalidatePath(`/${locale}/admin/products/${productId}`);
}

/* ───────────── Sleeve («نص كم» / «كم طويل») ───────────── */

/** «أضف نسخة كم طويل»: short-sleeve tags + matching long-sleeve variants (stock 0). Idempotent. */
export async function addLongSleeveVersion(fd: FormData): Promise<ActionState> {
  await requireUser("admin");
  const productId = Number(fd.get("productId"));
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const t = tr(locale);
  if (!productId) return { ok: false, message: t("المنتج مش موجود", "Product not found") };
  const res = await db.transaction((tx) => addLongSleeve(tx, productId));
  invalidate("catalog");
  revalidatePath(`/${locale}/admin/products/${productId}`);
  return {
    ok: true,
    message: res.created
      ? t(`انعمل ${res.created} متغير كم طويل (مخزون 0)`, `${res.created} long-sleeve variants created (stock 0)`)
      : t("نسخة الكم الطويل موجودة أصلاً", "The long-sleeve version already exists"),
  };
}

/** Undo: only while the long-sleeve variants have no stock, orders or purchases. */
export async function removeLongSleeveVersion(fd: FormData): Promise<ActionState> {
  await requireUser("admin");
  const productId = Number(fd.get("productId"));
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const t = tr(locale);
  if (!productId) return { ok: false, message: t("المنتج مش موجود", "Product not found") };
  const res = await db.transaction((tx) => removeLongSleeve(tx, productId));
  if (!res.ok) {
    const why = {
      stock: t("في مخزون بالكم الطويل — صفّره أول", "Long sleeves have stock — set it to 0 first"),
      orders: t("في طلبات عالكم الطويل، ما بينشال", "Long sleeves have orders and can't be removed"),
      purchases: t("في مشتريات عالكم الطويل، ما بينشال", "Long sleeves have purchases and can't be removed"),
    }[res.reason];
    return { ok: false, message: why };
  }
  invalidate("catalog");
  revalidatePath(`/${locale}/admin/products/${productId}`);
  return { ok: true, message: t(`انشال الكم الطويل (${res.removed})`, `Long sleeves removed (${res.removed})`) };
}

const VariantSchema = z.object({
  id: z.coerce.number().int(),
  sku: z.string().trim().min(1).max(80),
  barcode: zf.optional(80),
  price: zf.optionalMoney,
  costPrice: zf.optionalMoney,
  isActive: zf.bool,
});

export async function updateVariant(fd: FormData) {
  await requireUser("admin");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const productId = Number(fd.get("productId"));
  const d = VariantSchema.safeParse(formDataObject(fd));
  if (!d.success) redirect(`/${locale}/admin/products/${productId}?error=variant#variants`);
  const { id, ...values } = d.data;
  const clash = await db.query.productVariants.findFirst({ where: eq(schema.productVariants.sku, values.sku), columns: { id: true } });
  if (clash && clash.id !== id) redirect(`/${locale}/admin/products/${productId}?error=sku#variants`);
  await db.update(schema.productVariants).set(values).where(eq(schema.productVariants.id, id));
  invalidate("catalog");
  revalidatePath(`/${locale}/admin/products/${productId}`);
}

export async function deleteVariant(fd: FormData) {
  await requireUser("admin");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const productId = Number(fd.get("productId"));
  const id = Number(fd.get("id"));
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.orderItems)
    .where(eq(schema.orderItems.variantId, id));
  const [{ p }] = await db
    .select({ p: sql<number>`count(*)::int` })
    .from(schema.purchaseItems)
    .where(eq(schema.purchaseItems.variantId, id));
  if (n > 0 || p > 0) {
    // Has history → keep it for reports, just hide it.
    await db.update(schema.productVariants).set({ isActive: false }).where(eq(schema.productVariants.id, id));
  } else {
    await db.delete(schema.productVariants).where(eq(schema.productVariants.id, id));
  }
  invalidate("catalog");
  revalidatePath(`/${locale}/admin/products/${productId}`);
}

/* ───────────── Images ───────────── */

const ImagesAdd = z.object({
  productId: z.number().int().positive(),
  urls: z
    .array(z.string().trim().max(1000).regex(/^https?:\/\/\S+$/i))
    .min(1)
    .max(30),
});

/**
 * Append images (in the given order) after the product's last image. The
 * product row is locked first, so two saves at the same time (two upload
 * batches, or an upload and a pasted URL) can't read the same max(sortOrder).
 * Returns a result (the uploader shows it) instead of throwing.
 */
export async function addProductImages(input: { productId: number; urls: string[] }): Promise<ImageActionResult> {
  try {
    await requireUser("admin");
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, message: "غير مسموح / Not allowed" };
    throw e;
  }
  const parsed = ImagesAdd.safeParse(input);
  if (!parsed.success) return { ok: false, message: "رابط صورة غير صحيح / Invalid image URL" };
  const { productId, urls } = parsed.data;
  try {
    const found = await db.transaction(async (tx) => {
      const [p] = await tx.select({ id: schema.products.id }).from(schema.products).where(eq(schema.products.id, productId)).for("update");
      if (!p) return false;
      const [{ max }] = await tx
        .select({ max: sql<number>`coalesce(max(${schema.productImages.sortOrder}), -1)::int` })
        .from(schema.productImages)
        .where(eq(schema.productImages.productId, productId));
      await tx.insert(schema.productImages).values(urls.map((url, i) => ({ productId, url, sortOrder: max + 1 + i })));
      return true;
    });
    if (!found) return { ok: false, message: "المنتج مش موجود / Product not found" };
  } catch (e) {
    console.error("addProductImages failed", e);
    return { ok: false, message: "صار خطأ، جرّب كمان مرة / Something went wrong, try again" };
  }
  invalidate("catalog");
  revalidatePath("/[locale]/admin/(panel)/products/[id]", "page");
  return { ok: true };
}

/**
 * Image actions for the admin images manager (images-manager.tsx). Called
 * from a client component, so they return a result instead of throwing: the
 * UI shows pending → saved / error for every tap.
 */
export type ImageActionResult = { ok: true } | { ok: false; message: string };

const ImageRef = z.object({ productId: z.number().int().positive(), imageId: z.number().int().positive() });
const ImageMove = ImageRef.extend({ to: z.enum(["up", "down", "first"]) });
const ImageColor = ImageRef.extend({ attributeValueId: z.number().int().positive().nullable() });

async function imageAction<S extends z.ZodType>(schemaIn: S, input: unknown, fn: (d: z.infer<S>) => Promise<string | void>): Promise<ImageActionResult> {
  try {
    await requireUser("admin");
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, message: "غير مسموح / Not allowed" };
    throw e;
  }
  const parsed = schemaIn.safeParse(input);
  if (!parsed.success) return { ok: false, message: "طلب غير صحيح / Invalid request" };
  try {
    const err = await fn(parsed.data);
    if (err) return { ok: false, message: err };
  } catch (e) {
    console.error("image action failed", e);
    return { ok: false, message: "صار خطأ، جرّب كمان مرة / Something went wrong, try again" };
  }
  invalidate("catalog");
  revalidatePath("/[locale]/admin/(panel)/products/[id]", "page");
  return { ok: true };
}

/** Move an image one step earlier/later, or to the front (= main image). Order is saved as sortOrder 0..n. */
export async function moveProductImage(input: { productId: number; imageId: number; to: "up" | "down" | "first" }) {
  return imageAction(ImageMove, input, async ({ productId, imageId, to }) => {
    const images = await db.query.productImages.findMany({
      where: eq(schema.productImages.productId, productId),
      orderBy: (i, { asc }) => [asc(i.sortOrder), asc(i.id)],
      columns: { id: true },
    });
    const idx = images.findIndex((i) => i.id === imageId);
    if (idx < 0) return "الصورة مش موجودة / Image not found";
    const order = images.map((i) => i.id);
    if (to === "first") {
      order.splice(idx, 1);
      order.unshift(imageId);
    } else {
      const swap = to === "up" ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= order.length) return;
      [order[idx], order[swap]] = [order[swap], order[idx]];
    }
    await db.transaction(async (tx) => {
      for (const [i, id] of order.entries()) await tx.update(schema.productImages).set({ sortOrder: i }).where(eq(schema.productImages.id, id));
    });
  });
}

/** Link an image to a color value (null = all colors). */
export async function setProductImageColor(input: { productId: number; imageId: number; attributeValueId: number | null }) {
  return imageAction(ImageColor, input, async ({ productId, imageId, attributeValueId }) => {
    const res = await db
      .update(schema.productImages)
      .set({ attributeValueId })
      .where(and(eq(schema.productImages.id, imageId), eq(schema.productImages.productId, productId)))
      .returning({ id: schema.productImages.id });
    if (!res.length) return "الصورة مش موجودة / Image not found";
  });
}

export async function removeProductImage(input: { productId: number; imageId: number }) {
  return imageAction(ImageRef, input, async ({ productId, imageId }) => {
    const res = await db
      .delete(schema.productImages)
      .where(and(eq(schema.productImages.id, imageId), eq(schema.productImages.productId, productId)))
      .returning({ id: schema.productImages.id });
    if (!res.length) return "الصورة مش موجودة / Image not found";
  });
}

/** Per-product size chart (empty = use the category's). Returns a result for ActionForm. */
export async function saveProductSizeChart(fd: FormData) {
  await requireUser("admin");
  const productId = Number(fd.get("productId"));
  if (!(productId > 0)) return { ok: false as const, message: "طلب غير صحيح / Invalid request" };
  let chart;
  try {
    chart = parseSizeChart(String(fd.get("sizeChart") ?? ""));
  } catch {
    return { ok: false as const, message: "جدول المقاسات غير صحيح / Invalid size chart" };
  }
  await db.update(schema.products).set({ sizeChart: chart, updatedAt: new Date() }).where(eq(schema.products.id, productId));
  invalidate("catalog");
  revalidatePath("/[locale]/admin/(panel)/products/[id]", "page");
}

/* ───────────── Product-level ───────────── */

export async function duplicateProduct(fd: FormData) {
  await requireUser("admin");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const id = Number(fd.get("id"));
  const p = await db.query.products.findFirst({
    where: eq(schema.products.id, id),
    with: { images: true, variants: { with: { options: true } }, collections: true },
  });
  if (!p) redirect(`/${locale}/admin/products`);

  const newId = await db.transaction(async (tx) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id: _id, createdAt, updatedAt, salesCount, ...rest } = p;
    const [np] = await tx
      .insert(schema.products)
      .values({
        ...rest,
        slug: await uniqueSlug(`${p.slug}-copy`),
        nameAr: `${p.nameAr} (نسخة)`,
        nameEn: `${p.nameEn} (copy)`,
        status: "draft",
      })
      .returning({ id: schema.products.id });
    if (p.collections.length) {
      await tx.insert(schema.productCollections).values(p.collections.map((c) => ({ productId: np.id, collectionId: c.collectionId })));
    }
    if (p.images.length) {
      await tx.insert(schema.productImages).values(
        p.images.map((im) => ({ productId: np.id, url: im.url, altAr: im.altAr, altEn: im.altEn, attributeValueId: im.attributeValueId, sortOrder: im.sortOrder })),
      );
    }
    for (const v of p.variants) {
      const [nv] = await tx
        .insert(schema.productVariants)
        .values({ productId: np.id, sku: `${v.sku.replace(/^P\d+/, `P${np.id}`)}`, price: v.price, costPrice: v.costPrice, isActive: v.isActive })
        .onConflictDoNothing()
        .returning({ id: schema.productVariants.id });
      if (nv && v.options.length) {
        await tx.insert(schema.variantAttributeValues).values(v.options.map((o) => ({ variantId: nv.id, attributeValueId: o.attributeValueId })));
      }
    }
    return np.id;
  });
  invalidate("catalog");
  redirect(`/${locale}/admin/products/${newId}?created=1`);
}

export async function deleteProduct(fd: FormData) {
  await requireUser("admin");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const id = Number(fd.get("id"));
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.orderItems)
    .innerJoin(schema.productVariants, eq(schema.productVariants.id, schema.orderItems.variantId))
    .where(eq(schema.productVariants.productId, id));
  const [{ p }] = await db
    .select({ p: sql<number>`count(*)::int` })
    .from(schema.purchaseItems)
    .innerJoin(schema.productVariants, eq(schema.productVariants.id, schema.purchaseItems.variantId))
    .where(eq(schema.productVariants.productId, id));
  if (n > 0 || p > 0) {
    // Has sales/purchase history → archive instead of deleting.
    await db.update(schema.products).set({ status: "archived" }).where(eq(schema.products.id, id));
  } else {
    await db.delete(schema.products).where(eq(schema.products.id, id));
  }
  invalidate("catalog");
  redirect(`/${locale}/admin/products`);
}
