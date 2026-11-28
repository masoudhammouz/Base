"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { adminAction, UserError, zf } from "@/lib/action";
import { requireUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { moveStock } from "@/lib/inventory";
import { formDataObject, slugify } from "@/lib/utils";

const ProductSchema = z.object({
  id: zf.optionalInt,
  locale: z.enum(["ar", "en"]),
  nameAr: zf.required(200),
  nameEn: zf.required(200),
  slug: zf.text(200),
  categoryId: zf.optionalInt,
  descriptionAr: zf.optional(5000),
  descriptionEn: zf.optional(5000),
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

export const saveProduct = adminAction("admin", ProductSchema, async (d) => {
  const { id, locale, ...rest } = d;
  if (rest.compareAtPrice && Number(rest.compareAtPrice) <= Number(rest.price)) {
    throw new UserError("السعر قبل الخصم لازم يكون أعلى من السعر / Compare-at price must be higher than price");
  }
  const slug = await uniqueSlug(slugify(rest.slug || rest.nameEn || rest.nameAr) || `product-${Date.now()}`, id);
  const values = { ...rest, slug };

  let productId = id;
  if (productId) {
    await db.update(schema.products).set(values).where(eq(schema.products.id, productId));
  } else {
    const [row] = await db.insert(schema.products).values(values).returning({ id: schema.products.id });
    productId = row.id;
  }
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
      const code = combo
        .map((id) => valueById.get(id)!.valueEn.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))
        .join("-");
      let sku = `P${productId}-${code}`;
      const clash = await tx.query.productVariants.findFirst({ where: eq(schema.productVariants.sku, sku), columns: { id: true } });
      if (clash) sku = `${sku}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

      const [variant] = await tx.insert(schema.productVariants).values({ productId, sku }).returning({ id: schema.productVariants.id });
      await tx.insert(schema.variantAttributeValues).values(combo.map((attributeValueId) => ({ variantId: variant.id, attributeValueId })));
      if (initialStock > 0) {
        await moveStock(tx, {
          variantId: variant.id,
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

export async function addProductImages(productId: number, urls: string[]) {
  await requireUser("admin");
  const clean = urls.map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u)).slice(0, 30);
  if (!clean.length) return;
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${schema.productImages.sortOrder}), -1)::int` })
    .from(schema.productImages)
    .where(eq(schema.productImages.productId, productId));
  await db.insert(schema.productImages).values(clean.map((url, i) => ({ productId, url, sortOrder: max + 1 + i })));
  invalidate("catalog");
  revalidatePath("/[locale]/admin/products/[id]", "page");
}

export async function updateProductImage(fd: FormData) {
  await requireUser("admin");
  const id = Number(fd.get("id"));
  const productId = Number(fd.get("productId"));
  const color = String(fd.get("attributeValueId") ?? "");
  const move = String(fd.get("move") ?? "");

  if (move) {
    const images = await db.query.productImages.findMany({
      where: eq(schema.productImages.productId, productId),
      orderBy: (i, { asc }) => [asc(i.sortOrder), asc(i.id)],
    });
    const idx = images.findIndex((i) => i.id === id);
    const swap = move === "up" ? idx - 1 : idx + 1;
    if (idx >= 0 && swap >= 0 && swap < images.length) {
      [images[idx], images[swap]] = [images[swap], images[idx]];
      await db.transaction(async (tx) => {
        for (const [i, im] of images.entries()) {
          await tx.update(schema.productImages).set({ sortOrder: i }).where(eq(schema.productImages.id, im.id));
        }
      });
    }
  } else {
    await db
      .update(schema.productImages)
      .set({ attributeValueId: color ? Number(color) : null })
      .where(and(eq(schema.productImages.id, id), eq(schema.productImages.productId, productId)));
  }
  invalidate("catalog");
  revalidatePath("/[locale]/admin/products/[id]", "page");
}

export async function deleteProductImage(fd: FormData) {
  await requireUser("admin");
  await db.delete(schema.productImages).where(eq(schema.productImages.id, Number(fd.get("id"))));
  invalidate("catalog");
  revalidatePath("/[locale]/admin/products/[id]", "page");
}

/* ───────────── Product-level ───────────── */

export async function duplicateProduct(fd: FormData) {
  await requireUser("admin");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const id = Number(fd.get("id"));
  const p = await db.query.products.findFirst({
    where: eq(schema.products.id, id),
    with: { images: true, variants: { with: { options: true } } },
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
