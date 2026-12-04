import { asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { setRequestLocale } from "next-intl/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePageUser, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { invalidate } from "@/lib/cache";
import { tr } from "@/lib/t";
import { formDataObject } from "@/lib/utils";
import { ActionForm } from "@/components/form";
import { Card, PageHeader } from "@/components/ui";
import { BostaLink } from "../bosta/order-card";

const ZoneSchema = z.object({
  id: z.string().optional(),
  nameAr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  price: z.string().regex(/^\d+(\.\d{1,2})?$/),
  freeShippingThreshold: z.string().refine((v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v)),
  estimatedDaysMin: z.string(),
  estimatedDaysMax: z.string(),
  providerZoneCode: z.string().max(80),
  sortOrder: z.coerce.number().int().default(0),
  isActive: z.string().optional(),
});

async function saveZone(fd: FormData) {
  "use server";
  const me = await requireUser("admin");
  const d = ZoneSchema.safeParse(formDataObject(fd));
  // ActionForm shows this as "⚠ …" instead of a false "✓ Saved".
  if (!d.success) return { ok: false, message: "في حقول غير صحيحة، راجعها / Some fields are invalid" };
  const { id, ...v } = d.data;
  const values = {
    nameAr: v.nameAr,
    nameEn: v.nameEn,
    price: v.price,
    freeShippingThreshold: v.freeShippingThreshold || null,
    estimatedDaysMin: v.estimatedDaysMin ? Number(v.estimatedDaysMin) : null,
    estimatedDaysMax: v.estimatedDaysMax ? Number(v.estimatedDaysMax) : null,
    providerZoneCode: v.providerZoneCode || null,
    sortOrder: v.sortOrder,
    isActive: v.isActive === "on",
  };
  if (id) await db.update(schema.shippingZones).set(values).where(eq(schema.shippingZones.id, Number(id)));
  else await db.insert(schema.shippingZones).values(values);
  audit(id ? "admin.zone.updated" : "admin.zone.created", { by: me.email, zoneId: id ?? null, name: values.nameEn, price: values.price, freeFrom: values.freeShippingThreshold, active: values.isActive });
  invalidate("zones");
  revalidatePath("/[locale]/admin/(panel)/shipping", "page");
}

export default async function ShippingPage({ params }: PageProps<"/[locale]/admin/shipping">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const zones = await db.select().from(schema.shippingZones).orderBy(asc(schema.shippingZones.sortOrder), asc(schema.shippingZones.id));

  const row = (z?: (typeof zones)[number]) => (
    <ActionForm action={saveZone} key={z?.id ?? "new"} className="grid items-end gap-2 border-b pb-4 last:border-0 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_90px_110px_70px_70px_auto]">
      <input type="hidden" name="id" value={z?.id ?? ""} />
      <input type="hidden" name="providerZoneCode" value={z?.providerZoneCode ?? ""} />
      <label className="text-xs">
        {t("الاسم (عربي)", "Name (AR)")}
        <input name="nameAr" defaultValue={z?.nameAr} dir="rtl" className="input" required />
      </label>
      <label className="text-xs">
        {t("الاسم (إنجليزي)", "Name (EN)")}
        <input name="nameEn" defaultValue={z?.nameEn} dir="ltr" className="input" required />
      </label>
      <label className="text-xs">
        {t("السعر", "Price")}
        <input name="price" defaultValue={z?.price} inputMode="decimal" className="input" required />
      </label>
      <label className="text-xs">
        {t("مجاني فوق", "Free above")}
        <input name="freeShippingThreshold" defaultValue={z?.freeShippingThreshold ?? ""} inputMode="decimal" className="input" />
      </label>
      <label className="text-xs">
        {t("أيام من", "Days from")}
        <input name="estimatedDaysMin" defaultValue={z?.estimatedDaysMin ?? ""} type="number" className="input" />
      </label>
      <label className="text-xs">
        {t("لـ", "to")}
        <input name="estimatedDaysMax" defaultValue={z?.estimatedDaysMax ?? ""} type="number" className="input" />
      </label>
      <div className="flex items-center gap-3">
        <input type="hidden" name="sortOrder" value={z?.sortOrder ?? zones.length} />
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" name="isActive" defaultChecked={z?.isActive ?? true} />
          {t("فعّالة", "Active")}
        </label>
        <button className={z ? "btn-secondary" : "btn-primary"}>{z ? t("حفظ", "Save") : t("إضافة", "Add")}</button>
      </div>
    </ActionForm>
  );

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title={t("مناطق التوصيل", "Shipping zones")} subtitle={t("الزبون بيختار منطقته وسعر التوصيل بينحسب لحاله.", "Customers pick a zone; the fee is applied automatically.")} actions={<BostaLink locale={locale} />} />
      <Card>
        <div className="space-y-4">{zones.map((z) => row(z))}</div>
      </Card>
      <Card title={t("منطقة جديدة", "New zone")}>{row()}</Card>
    </div>
  );
}
