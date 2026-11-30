import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { tr } from "@/lib/t";
import { PageHeader } from "@/components/ui";
import { ManualOrderForm } from "./manual-order-form";

/** Server part of /admin/orders/new (manual order or exchange). */
export async function NewOrderPage({ locale, exchangeOf }: { locale: string; exchangeOf: number | null }) {
  const t = tr(locale);
  const zones = await db.select().from(schema.shippingZones).where(eq(schema.shippingZones.isActive, true)).orderBy(asc(schema.shippingZones.sortOrder));
  const original = exchangeOf ? await db.query.orders.findFirst({ where: eq(schema.orders.id, exchangeOf), with: { items: true } }) : null;

  return (
    <div className="max-w-5xl">
      <PageHeader
        title={original ? `${t("طلب تبديل للطلب", "Exchange for order")} #${original.orderNumber}` : t("طلب يدوي جديد", "New manual order")}
        subtitle={
          original
            ? t("اختار القطع اللي رجعت (بترجع للمخزن وقيمتها بتنخصم) والقطع الجديدة. التوصيل على الزبون.", "Pick returned items (restocked, value credited) and the new items. Delivery is charged.")
            : t("للطلبات اللي بتوصلك على إنستغرام أو واتساب — بتنخصم من المخزن وبتبين بالتقارير.", "For Instagram / WhatsApp orders — deducts stock and shows in reports.")
        }
      />
      <ManualOrderForm
        zones={zones.map((z) => ({ id: z.id, nameAr: z.nameAr, nameEn: z.nameEn, price: z.price }))}
        original={
          original
            ? {
                id: original.id,
                name: original.customerName,
                phone: original.phone,
                altPhone: original.altPhone ?? "",
                zoneId: original.shippingZoneId ?? 0,
                city: original.city ?? "",
                area: original.area ?? "",
                address: original.address,
                note: original.exchangeRequestNote ?? "",
                items: original.items.map((i) => ({
                  id: i.id,
                  nameAr: i.productNameAr,
                  nameEn: i.productNameEn,
                  labelAr: i.variantLabelAr ?? "",
                  labelEn: i.variantLabelEn ?? "",
                  qty: i.quantity,
                  unitPrice: i.unitPrice,
                })),
              }
            : null
        }
      />
    </div>
  );
}
