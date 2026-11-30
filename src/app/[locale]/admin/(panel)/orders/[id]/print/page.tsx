import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { img } from "@/lib/images";
import { formatDate } from "@/lib/utils";
import { PrintButton } from "@/components/print-button";

/** Printable invoice + waybill (always Arabic, for the courier). */
export default async function PrintOrderPage({ params }: PageProps<"/[locale]/admin/orders/[id]/print">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "staff");
  const s = await getSettings();
  const order = await db.query.orders.findFirst({ where: eq(schema.orders.id, Number(id)), with: { items: true, zone: true } });
  if (!order) notFound();

  return (
    <div dir="rtl" className="mx-auto max-w-3xl space-y-6 bg-white p-6 text-sm print:max-w-none print:p-0">
      <div className="flex justify-end print:hidden">
        <PrintButton />
      </div>

      <section className="rounded-xl border-2 border-dashed border-neutral-400 p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-neutral-500">بوليصة شحن</p>
            <p className="text-3xl font-bold">#{order.orderNumber}</p>
          </div>
          <div className="text-end">
            <p className="text-xs text-neutral-500">المبلغ المطلوب تحصيله</p>
            <p className="text-3xl font-bold">{order.total} ₪</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-neutral-500">المستلم</p>
            <p className="text-lg font-bold">{order.customerName}</p>
            <p className="text-lg" dir="ltr" style={{ textAlign: "right" }}>
              {order.phone} {order.altPhone && ` / ${order.altPhone}`}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">العنوان</p>
            <p className="font-bold">{[order.zone?.nameAr, order.city].filter(Boolean).join(" — ")}</p>
            {order.area && <p className="font-bold">الحي: {order.area}</p>}
            <p>{order.address}</p>
            {order.customerNote && <p className="mt-1 text-sm">ملاحظات التوصيل: {order.customerNote}</p>}
          </div>
        </div>
        <p className="mt-3 text-xs text-neutral-500">
          المرسل: {s.storeNameAr} {s.phone && `· ${s.phone}`} · عدد القطع: {order.items.reduce((n, i) => n + i.quantity, 0)}
        </p>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-3">
            {s.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img(s.logoUrl, 200)} alt="" className="h-12 w-auto" />
            )}
            <div>
              <p className="text-lg font-bold">{s.storeNameAr}</p>
              <p className="text-xs text-neutral-500">{s.phone}</p>
            </div>
          </div>
          <div className="text-end">
            <p className="font-bold">فاتورة #{order.orderNumber}</p>
            <p className="text-xs text-neutral-500">{formatDate(order.createdAt, "ar")}</p>
          </div>
        </div>
        <table className="w-full">
          <thead className="border-b text-xs text-neutral-500">
            <tr>
              <th className="py-2 text-start">الصنف</th>
              <th className="py-2 text-start">الكمية</th>
              <th className="py-2 text-start">السعر</th>
              <th className="py-2 text-start">المجموع</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {order.items.map((i) => (
              <tr key={i.id}>
                <td className="py-2">
                  {i.productNameAr} <span className="text-xs text-neutral-500">({i.variantLabelAr})</span>
                </td>
                <td className="py-2">{i.quantity}</td>
                <td className="py-2">{i.unitPrice}</td>
                <td className="py-2">{i.lineTotal}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ms-auto w-60 space-y-1 border-t pt-2">
          <p className="flex justify-between">
            <span>المجموع</span>
            <span>{order.subtotal}</span>
          </p>
          {Number(order.discount) > 0 && (
            <p className="flex justify-between">
              <span>الخصم</span>
              <span>-{order.discount}</span>
            </p>
          )}
          <p className="flex justify-between">
            <span>التوصيل</span>
            <span>{order.shippingFee}</span>
          </p>
          <p className="flex justify-between text-base font-bold">
            <span>الإجمالي</span>
            <span>{order.total} ₪</span>
          </p>
        </div>
        <p className="text-center text-xs text-neutral-500">
          الدفع نقداً عند الاستلام · التبديل خلال {s.exchangeDays === 1 ? "يوم" : `${s.exchangeDays} أيام`} من الاستلام · شكراً لتسوقك معنا
        </p>
      </section>
    </div>
  );
}
