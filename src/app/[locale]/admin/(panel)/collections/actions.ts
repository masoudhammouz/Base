"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { adminAction, UserError, zf } from "@/lib/action";
import { requireUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { formDataObject, slugify } from "@/lib/utils";

const C = schema.collections;
const PC = schema.productCollections;
const LIST = "/[locale]/admin/(panel)/collections";

const CollectionSchema = z.object({
  id: zf.optionalInt,
  locale: z.enum(["ar", "en"]),
  nameAr: zf.required(160),
  nameEn: zf.required(160),
  slug: zf.text(160),
  descriptionAr: zf.optional(2000),
  descriptionEn: zf.optional(2000),
  imageUrl: zf.url,
  accentColor: z
    .string()
    .trim()
    .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "لون غير صحيح / Invalid color")
    .transform((v) => (v === "" ? null : v.toLowerCase())),
  isActive: zf.bool,
});

export const saveCollection = adminAction("admin", CollectionSchema, async (d) => {
  const slug = slugify(d.slug || d.nameEn || d.nameAr);
  if (!slug) throw new UserError("الرابط مطلوب / Slug required");
  const clash = await db.query.collections.findFirst({ where: eq(C.slug, slug), columns: { id: true } });
  if (clash && clash.id !== d.id) throw new UserError("الرابط مستخدم لمجموعة ثانية / Slug already used");

  const values = {
    nameAr: d.nameAr,
    nameEn: d.nameEn,
    slug,
    descriptionAr: d.descriptionAr,
    descriptionEn: d.descriptionEn,
    imageUrl: d.imageUrl,
    accentColor: d.accentColor,
    isActive: d.isActive,
    updatedAt: new Date(),
  };
  let id = d.id;
  if (id) {
    await db.update(C).set(values).where(eq(C.id, id));
  } else {
    // New collections go last.
    const all = await db.select({ sortOrder: C.sortOrder }).from(C);
    const sortOrder = all.reduce((m, r) => Math.max(m, r.sortOrder + 1), 0);
    const [row] = await db.insert(C).values({ ...values, sortOrder }).returning({ id: C.id });
    id = row.id;
  }
  invalidate("catalog");
  revalidatePath(LIST, "page");
  if (!d.id) redirect(`/${d.locale}/admin/collections/${id}?saved=1`);
});

export async function deleteCollection(fd: FormData) {
  await requireUser("admin");
  const id = Number(fd.get("id"));
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  // Products are not deleted, only unlinked (FK cascade on product_collections).
  if (id > 0) await db.delete(C).where(eq(C.id, id));
  invalidate("catalog");
  redirect(`/${locale}/admin/collections`);
}

/** Move a collection one step up/down; the order is saved as sortOrder 0..n. */
export async function moveCollection(fd: FormData) {
  await requireUser("admin");
  const id = Number(fd.get("id"));
  const dir = fd.get("dir") === "down" ? 1 : -1;
  const rows = await db.select({ id: C.id }).from(C).orderBy(asc(C.sortOrder), asc(C.id));
  const order = rows.map((r) => r.id);
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  await db.transaction(async (tx) => {
    for (const [n, cid] of order.entries()) await tx.update(C).set({ sortOrder: n }).where(eq(C.id, cid));
  });
  invalidate("catalog");
  revalidatePath(LIST, "page");
}

export async function toggleCollection(fd: FormData) {
  await requireUser("admin");
  const id = Number(fd.get("id"));
  const active = fd.get("active") === "1";
  await db.update(C).set({ isActive: active, updatedAt: new Date() }).where(eq(C.id, id));
  invalidate("catalog");
  revalidatePath(LIST, "page");
}

/** Name of the filter on listings ("الموسم" / "Season"); empty → "المجموعة" / "Collection". */
const LabelSchema = z.object({ collectionsLabelAr: zf.optional(60), collectionsLabelEn: zf.optional(60) });

export async function saveCollectionsLabel(fd: FormData) {
  await requireUser("admin");
  const d = LabelSchema.safeParse(formDataObject(fd));
  if (!d.success) return { ok: false as const, message: "غير صحيح / Invalid" };
  await db.update(schema.settings).set(d.data).where(eq(schema.settings.id, 1));
  invalidate("settings");
  revalidatePath(LIST, "page");
}

/* ───────────── Products ↔ collections ───────────── */

const Ids = z.array(z.coerce.number().int().positive()).max(500);

/** Products list bulk action: add / remove the selected products to / from one collection. */
export async function bulkCollection(fd: FormData) {
  await requireUser("admin");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const back = String(fd.get("back") ?? "");
  const wanted = [...new Set(Ids.parse(fd.getAll("productId")))];
  const productIds = wanted.length
    ? (await db.select({ id: schema.products.id }).from(schema.products).where(inArray(schema.products.id, wanted))).map((r) => r.id)
    : [];
  const collectionId = Number(fd.get("collectionId"));
  const mode = fd.get("mode") === "remove" ? "remove" : "add";
  // Back to the same filtered list, with the result in ?bulk=…
  const to = (q: string) => {
    const url = new URL(back.startsWith("/admin/products") ? back : "/admin/products", "http://x");
    for (const k of ["bulk", "n"]) url.searchParams.delete(k);
    for (const [k, v] of new URLSearchParams(q)) url.searchParams.set(k, v);
    return `/${locale}${url.pathname}${url.search}`;
  };
  if (!productIds.length) redirect(to("bulk=none"));
  const collection = collectionId > 0 ? await db.query.collections.findFirst({ where: eq(C.id, collectionId), columns: { id: true } }) : null;
  if (!collection) redirect(to("bulk=no-collection"));
  if (mode === "add") {
    await db.insert(PC).values(productIds.map((productId) => ({ productId, collectionId }))).onConflictDoNothing();
  } else {
    await db.delete(PC).where(and(eq(PC.collectionId, collectionId), inArray(PC.productId, productIds)));
  }
  invalidate("catalog");
  revalidatePath("/[locale]/admin/(panel)/products", "page");
  redirect(to(`bulk=${mode}&n=${productIds.length}`));
}
