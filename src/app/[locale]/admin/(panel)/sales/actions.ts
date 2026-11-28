"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { adminAction, UserError, zf, type ActionState } from "@/lib/action";
import { invalidate } from "@/lib/cache";
import { coversSql, expandCategories } from "@/lib/sales";
import { fromLocalInput } from "@/lib/tz";

const ids = (fd: FormData, key: string) =>
  [
    ...new Set(
      fd
        .getAll(key)
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ].slice(0, 2000);

const SaleSchema = z.object({
  id: z.string().optional(),
  locale: z.string(),
  nameAr: zf.required(160),
  nameEn: zf.required(160),
  type: z.enum(["percent", "fixed"]),
  value: zf.money.refine((v) => Number(v) > 0, "لازم أكبر من صفر / Must be above 0"),
  startsAt: z.string().trim(),
  endsAt: z.string().trim(),
  isActive: zf.bool,
  scope: z.enum(["all", "categories", "products"]),
  badgeAr: zf.optional(40),
  badgeEn: zf.optional(40),
});

function done(locale: string, msg: string): never {
  revalidatePath("/[locale]/admin/(panel)/sales", "layout");
  revalidatePath("/[locale]/admin/(panel)/products/[id]", "page");
  redirect(`/${locale === "en" ? "en" : "ar"}/admin/sales?${msg}=1`);
}

/** Saving a sale clears the sales list cache and the catalog cache. */
function invalidateSales() {
  invalidate("sales", "catalog");
}

export const saveSale = adminAction("admin", SaleSchema, async (d, _user, fd): Promise<ActionState> => {
  if (d.type === "percent" && Number(d.value) > 100) return { ok: false, errors: { value: "الحد الأقصى 100% / Max 100%" } };
  const startsAt = d.startsAt ? fromLocalInput(d.startsAt) : new Date();
  if (!startsAt) return { ok: false, errors: { startsAt: "تاريخ غير صحيح / Invalid date" } };
  const endsAt = d.endsAt ? fromLocalInput(d.endsAt) : null;
  if (d.endsAt && !endsAt) return { ok: false, errors: { endsAt: "تاريخ غير صحيح / Invalid date" } };
  if (endsAt && endsAt <= startsAt) return { ok: false, errors: { endsAt: "لازم بعد البداية / Must be after the start" } };

  const categoryIds = d.scope === "categories" ? ids(fd, "categoryIds") : [];
  const productIds = d.scope === "products" ? ids(fd, "productIds") : [];
  const excludedProductIds = ids(fd, "excludedProductIds");
  if (d.scope === "categories" && !categoryIds.length) return { ok: false, errors: { scope: "اختار تصنيف واحد على الأقل / Pick at least one category" } };
  if (d.scope === "products" && !productIds.length) return { ok: false, errors: { scope: "اختار منتج واحد على الأقل / Pick at least one product" } };

  const values = {
    nameAr: d.nameAr,
    nameEn: d.nameEn,
    type: d.type,
    value: d.value,
    startsAt,
    endsAt,
    isActive: d.isActive,
    scope: d.scope,
    categoryIds,
    productIds,
    excludedProductIds,
    badgeAr: d.badgeAr,
    badgeEn: d.badgeEn,
  };
  if (d.id) {
    const [row] = await db
      .update(schema.sales)
      .set(values)
      .where(eq(schema.sales.id, Number(d.id)))
      .returning({ id: schema.sales.id });
    if (!row) throw new UserError("التخفيض غير موجود / Sale not found");
  } else {
    await db.insert(schema.sales).values(values);
  }
  invalidateSales();
  done(d.locale, "saved");
});

const PreviewSchema = z.object({
  scope: z.enum(["all", "categories", "products"]),
  categoryIds: z.array(z.number().int()).max(2000),
  productIds: z.array(z.number().int()).max(2000),
  excludedProductIds: z.array(z.number().int()).max(2000),
});

/** "This sale will cover X products" (published products), before saving. */
export async function previewSale(input: z.infer<typeof PreviewSchema>): Promise<{ count: number; total: number }> {
  await requireUser("admin");
  const d = PreviewSchema.parse(input);
  const p = schema.products;
  const rule = {
    scope: d.scope,
    categoryIds: d.scope === "categories" ? await expandCategories(d.categoryIds) : [],
    productIds: d.scope === "products" ? d.productIds : [],
    excludedProductIds: d.excludedProductIds,
  };
  const cond = coversSql(rule, p.id, p.categoryId);
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      count: cond ? sql<number>`(count(*) filter (where ${cond}))::int` : sql<number>`0`,
    })
    .from(p)
    .where(eq(p.status, "active"));
  return { count: row?.count ?? 0, total: row?.total ?? 0 };
}

export async function duplicateSale(fd: FormData) {
  await requireUser("admin");
  const locale = String(fd.get("locale") ?? "ar");
  const s = await db.query.sales.findFirst({ where: eq(schema.sales.id, Number(fd.get("id"))) });
  if (!s) done(locale, "error");
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, createdAt, updatedAt, ...rest } = s;
  // The copy starts switched off so it can be reviewed before going live.
  await db.insert(schema.sales).values({ ...rest, nameAr: `${rest.nameAr} (نسخة)`, nameEn: `${rest.nameEn} (copy)`, isActive: false });
  invalidateSales();
  done(locale, "duplicated");
}

export async function deleteSale(fd: FormData) {
  await requireUser("admin");
  const locale = String(fd.get("locale") ?? "ar");
  // Past orders keep their own copy of the sale (id + name + prices), so nothing else changes.
  await db.delete(schema.sales).where(eq(schema.sales.id, Number(fd.get("id"))));
  invalidateSales();
  done(locale, "deleted");
}

export async function toggleSale(fd: FormData) {
  await requireUser("admin");
  const locale = String(fd.get("locale") ?? "ar");
  const id = Number(fd.get("id"));
  await db
    .update(schema.sales)
    .set({ isActive: sql`not ${schema.sales.isActive}` })
    .where(eq(schema.sales.id, id));
  invalidateSales();
  done(locale, "saved");
}
