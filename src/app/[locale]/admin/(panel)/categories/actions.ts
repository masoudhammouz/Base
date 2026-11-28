"use server";

import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { SizeChart } from "@/db/schema";
import { adminAction, UserError, zf } from "@/lib/action";
import { requireUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { slugify } from "@/lib/utils";

const SizeChartSchema = z.object({
  columns: z.array(z.object({ key: z.string().min(1).max(40), labelAr: z.string().max(60), labelEn: z.string().max(60) })).max(10),
  rows: z
    .array(
      z.object({
        size: z.string().min(1).max(20),
        values: z.record(z.string(), z.number().nullable()),
        heightMin: z.number().nullable().optional(),
        heightMax: z.number().nullable().optional(),
        weightMin: z.number().nullable().optional(),
        weightMax: z.number().nullable().optional(),
      }),
    )
    .max(20),
});

const CategorySchema = z.object({
  id: zf.optionalInt,
  locale: z.enum(["ar", "en"]),
  nameAr: zf.required(160),
  nameEn: zf.required(160),
  slug: zf.text(160),
  parentId: zf.optionalInt,
  descriptionAr: zf.optional(2000),
  descriptionEn: zf.optional(2000),
  imageUrl: zf.url,
  accentColor: z
    .string()
    .trim()
    .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "لون غير صحيح / Invalid color")
    .transform((v) => (v === "" ? null : v.toLowerCase())),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: zf.bool,
  sizeChart: z.string().default(""),
});

export const saveCategory = adminAction("admin", CategorySchema, async (d) => {
  let sizeChart: SizeChart | null = null;
  if (d.sizeChart) {
    const parsed = SizeChartSchema.safeParse(JSON.parse(d.sizeChart));
    if (!parsed.success) throw new UserError("جدول المقاسات غير صحيح / Invalid size chart");
    sizeChart = parsed.data.rows.length ? parsed.data : null;
  }
  const slug = slugify(d.slug || d.nameEn || d.nameAr);
  if (!slug) throw new UserError("الرابط مطلوب / Slug required");
  if (d.id && d.parentId === d.id) throw new UserError("التصنيف ما بصير يكون أب لنفسه");

  const values = {
    nameAr: d.nameAr,
    nameEn: d.nameEn,
    slug,
    parentId: d.parentId,
    descriptionAr: d.descriptionAr,
    descriptionEn: d.descriptionEn,
    imageUrl: d.imageUrl,
    accentColor: d.accentColor,
    sortOrder: d.sortOrder,
    isActive: d.isActive,
    sizeChart,
  };

  const clash = await db.query.categories.findFirst({ where: eq(schema.categories.slug, slug) });
  if (clash && clash.id !== d.id) throw new UserError("الرابط مستخدم لتصنيف ثاني / Slug already used");

  let id = d.id;
  if (id) {
    await db.update(schema.categories).set(values).where(eq(schema.categories.id, id));
  } else {
    const [row] = await db.insert(schema.categories).values(values).returning({ id: schema.categories.id });
    id = row.id;
  }
  invalidate("catalog");
  if (!d.id) redirect(`/${d.locale}/admin/categories/${id}?saved=1`);
});

export async function deleteCategory(fd: FormData) {
  await requireUser("admin");
  const id = Number(fd.get("id"));
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.products)
    .where(eq(schema.products.categoryId, id));
  if (n > 0) redirect(`/${locale}/admin/categories/${id}?error=has-products`);
  await db.update(schema.categories).set({ parentId: null }).where(eq(schema.categories.parentId, id));
  await db.delete(schema.categories).where(eq(schema.categories.id, id));
  invalidate("catalog");
  redirect(`/${locale}/admin/categories`);
}
