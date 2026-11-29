import { desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { setRequestLocale } from "next-intl/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { requirePageUser, requireUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { formDataObject, formatPrice } from "@/lib/utils";
import { getSettings } from "@/lib/settings";
import { ActionForm } from "@/components/form";
import { Card, PageHeader, Table, Td } from "@/components/ui";

const SupplierSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(160),
  phone: z.string().trim().max(32),
  country: z.string().trim().max(80),
  notes: z.string().trim().max(1000),
});

async function saveSupplier(fd: FormData) {
  "use server";
  await requireUser("staff");
  const d = SupplierSchema.safeParse(formDataObject(fd));
  // ActionForm shows this as "⚠ …" instead of a false "✓ Saved".
  if (!d.success) return { ok: false, message: "في حقول غير صحيحة، راجعها / Some fields are invalid" };
  const { id, ...v } = d.data;
  const values = { name: v.name, phone: v.phone || null, country: v.country || null, notes: v.notes || null };
  if (id) await db.update(schema.suppliers).set(values).where(eq(schema.suppliers.id, Number(id)));
  else await db.insert(schema.suppliers).values(values);
  revalidatePath("/[locale]/admin/(panel)/suppliers", "page");
}

export default async function SuppliersPage({ params, searchParams }: PageProps<"/[locale]/admin/suppliers">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();

  const rows = await db
    .select({
      s: schema.suppliers,
      purchases: sql<number>`(select count(*)::int from ${schema.purchases} p where p.supplier_id = ${qcol(schema.suppliers)})`,
      total: sql<string>`(select coalesce(sum(total),0) from ${schema.purchases} p where p.supplier_id = ${qcol(schema.suppliers)})`,
    })
    .from(schema.suppliers)
    .orderBy(desc(schema.suppliers.createdAt));
  const editing = rows.find((r) => r.s.id === Number(sp.edit))?.s;

  const form = (sup?: typeof editing) => (
    <ActionForm action={saveSupplier} className="grid gap-3 md:grid-cols-2" key={sup?.id ?? "new"}>
      <input type="hidden" name="id" value={sup?.id ?? ""} />
      <input name="name" defaultValue={sup?.name} placeholder={t("اسم المورد", "Supplier name")} className="input" required />
      <input name="phone" defaultValue={sup?.phone ?? ""} placeholder={t("الهاتف", "Phone")} dir="ltr" className="input" />
      <input name="country" defaultValue={sup?.country ?? ""} placeholder={t("البلد", "Country")} className="input" />
      <input name="notes" defaultValue={sup?.notes ?? ""} placeholder={t("ملاحظات", "Notes")} className="input" />
      <div>
        <button className="btn-primary">{sup ? t("حفظ", "Save") : t("+ إضافة مورد", "+ Add supplier")}</button>
      </div>
    </ActionForm>
  );

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={t("الموردين", "Suppliers")} />
      <Card title={editing ? t("تعديل مورد", "Edit supplier") : t("مورد جديد", "New supplier")}>{form(editing)}</Card>
      {rows.length > 0 && (
        <Table head={[t("الاسم", "Name"), t("الهاتف", "Phone"), t("البلد", "Country"), t("فواتير الشراء", "Purchases"), t("المجموع", "Total"), ""]}>
          {rows.map((r) => (
            <tr key={r.s.id}>
              <Td className="font-medium">{r.s.name}</Td>
              <Td>
                <span dir="ltr">{r.s.phone}</span>
              </Td>
              <Td>{r.s.country}</Td>
              <Td>{r.purchases}</Td>
              <Td>{formatPrice(r.total, s.currencyCode, locale)}</Td>
              <Td>
                <a href={`?edit=${r.s.id}`} className="link text-sm">
                  {t("تعديل", "Edit")}
                </a>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
