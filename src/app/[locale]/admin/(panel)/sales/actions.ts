"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { adminAction, UserError, zf, type ActionState } from "@/lib/action";
import { invalidate } from "@/lib/cache";
import { coversSql, expandCategories, productsInCollections } from "@/lib/sales";
import { ruleFilters } from "@/lib/sale-match";
import { loadSleeve } from "@/lib/sleeve-db";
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
  /** Form only: "all" = whole store, "filter" = the chosen categories / collections / products. */
  scope: z.enum(["all", "filter"]),
  sleeve: z.enum(["", "short", "long"]).default(""),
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

  // Filters: OR inside each list, AND between lists (lib/sale-match.ts). Whole store = no list.
  const filtered = d.scope === "filter";
  const categoryIds = filtered ? ids(fd, "categoryIds") : [];
  const collectionIds = filtered ? ids(fd, "collectionIds") : [];
  const productIds = filtered ? ids(fd, "productIds") : [];
  const excludedProductIds = ids(fd, "excludedProductIds");
  if (filtered && !categoryIds.length && !collectionIds.length && !productIds.length) {
    return { ok: false, errors: { scope: "اختار تصنيف أو مجموعة أو منتج واحد على الأقل / Pick at least one category, collection or product" } };
  }

  const values = {
    nameAr: d.nameAr,
    nameEn: d.nameEn,
    type: d.type,
    value: d.value,
    startsAt,
    endsAt,
    isActive: d.isActive,
    categoryIds,
    collectionIds,
    productIds,
    sleeve: d.sleeve || null,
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
  categoryIds: z.array(z.number().int()).max(2000),
  collectionIds: z.array(z.number().int()).max(2000),
  productIds: z.array(z.number().int()).max(2000),
  sleeve: z.enum(["short", "long"]).nullable(),
  excludedProductIds: z.array(z.number().int()).max(2000),
});

/** "This sale will cover X products" (published products), before saving. */
export async function previewSale(input: z.infer<typeof PreviewSchema>): Promise<{ count: number; total: number }> {
  await requireUser("admin");
  const d = PreviewSchema.parse(input);
  const p = schema.products;
  // Same rule as the storefront (pass [] for "whole store").
  const [cats, members, sleeve] = await Promise.all([expandCategories(d.categoryIds), productsInCollections(d.collectionIds), loadSleeve()]);
  const rule = {
    ...ruleFilters(
      d,
      () => cats,
      (cs) => cs.flatMap((c) => members.get(c) ?? []),
    ),
    sleeve: d.sleeve,
    longSleeveIds: sleeve?.long.map((l) => l.id) ?? [],
    excludedProductIds: d.excludedProductIds,
  };
  // A product counts when some active variant gets the sale (sleeve filter).
  const cond = coversSql(rule, p.id, p.categoryId, "any-variant");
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
