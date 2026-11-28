"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { invalidate } from "@/lib/cache";
import { formDataObject, slugify } from "@/lib/utils";

const back = (locale: string, q = "") => redirect(`/${locale}/admin/attributes${q}`);
const loc = (fd: FormData) => (fd.get("locale") === "en" ? "en" : "ar");

const AttrSchema = z.object({
  nameAr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  type: z.enum(["select", "color"]),
});

export async function addAttribute(fd: FormData) {
  await requireUser("admin");
  const d = AttrSchema.safeParse(formDataObject(fd));
  if (!d.success) return back(loc(fd), "?error=invalid");
  const code = slugify(d.data.nameEn).replace(/-/g, "_") || `attr_${Date.now()}`;
  await db.insert(schema.attributes).values({ ...d.data, code }).onConflictDoNothing();
  invalidate("catalog");
  revalidatePath(`/${loc(fd)}/admin/attributes`);
}

const ValueSchema = z.object({
  id: z.string().optional(),
  attributeId: z.coerce.number().int(),
  valueAr: z.string().trim().min(1).max(120),
  valueEn: z.string().trim().min(1).max(120),
  colorHex: z
    .string()
    .trim()
    .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v))
    .transform((v) => (v === "" ? null : v)),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export async function saveAttributeValue(fd: FormData) {
  await requireUser("admin");
  const d = ValueSchema.safeParse(formDataObject(fd));
  if (!d.success) return back(loc(fd), "?error=invalid");
  const { id, ...values } = d.data;
  if (id) {
    await db.update(schema.attributeValues).set(values).where(eq(schema.attributeValues.id, Number(id)));
  } else {
    await db.insert(schema.attributeValues).values(values);
  }
  invalidate("catalog");
  revalidatePath(`/${loc(fd)}/admin/attributes`);
}

export async function deleteAttributeValue(fd: FormData) {
  await requireUser("admin");
  const id = Number(fd.get("id"));
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.variantAttributeValues)
    .where(eq(schema.variantAttributeValues.attributeValueId, id));
  if (n > 0) return back(loc(fd), "?error=in-use");
  await db.delete(schema.attributeValues).where(eq(schema.attributeValues.id, id));
  invalidate("catalog");
  revalidatePath(`/${loc(fd)}/admin/attributes`);
}
