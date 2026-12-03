import { notFound } from "next/navigation";
import { addressLine, cityArea } from "@/lib/address";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { hasRole, requirePageUser } from "@/lib/auth";
import { isEditable, isSentToBosta, orderToken, SOURCE_LABELS, STATUS_COLORS, STATUS_LABELS, TRANSITIONS } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { tr } from "@/lib/t";
import { formatDate, formatPrice, waLink } from "@/lib/utils";
import { productImg } from "@/lib/images";
import { Link } from "@/i18n/navigation";
import { Badge, Card, PageHeader } from "@/components/ui";
import { setOrderStatus, updateOrderMeta } from "../actions";
import { ActionForm } from "@/components/form";
import { ItemsEditor } from "./items-editor";
import { SENT_TO_BOSTA } from "./messages";
import { BostaOrderCard } from "../../bosta/order-card";

export default async function OrderAdminPage({ params, searchParams }: PageProps<"/[locale]/admin/orders/[id]">) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const user = await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();

  if (id === "new") {
    const { NewOrderPage } = await import("./new-order");
    return <NewOrderPage locale={locale} exchangeOf={Number(sp.exchange) || null} />;
  }

  const order = await db.query.orders.findFirst({
    where: eq(schema.orders.id, Number(id)),
    with: {
      items: { orderBy: (i, { asc }) => [asc(i.id)] },
      zone: true,
      customer: true,
      history: { orderBy: [asc(schema.orderStatusHistory.createdAt)] },
    },
  });
  if (!order) notFound();

  const [historyUsers, customerStats, exchanges, original, stockRows, imageRows] = await Promise.all([
    db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users),
    order.customerId
      ? db
          .select({ n: sql<number>`count(*)::int`, refused: sql<number>`count(*) filter (where status = 'returned')::int` })
          .from(schema.orders)
          .where(eq(schema.orders.customerId, order.customerId))
      : Promise.resolve([{ n: 0, refused: 0 }]),
    db.select({ id: schema.orders.id, orderNumber: schema.orders.orderNumber }).from(schema.orders).where(eq(schema.orders.exchangeOfOrderId, order.id)).orderBy(desc(schema.orders.id)),
    order.exchangeOfOrderId ? db.query.orders.findFirst({ where: eq(schema.orders.id, order.exchangeOfOrderId), columns: { id: true, orderNumber: true } }) : Promise.resolve(null),
    // Only when at least one item still has a variant (deleted variants leave variantId null → "in ()").
    order.items.some((i) => i.variantId)
      ? db
          .select({ id: schema.productVariants.id, stock: schema.productVariants.stockQuantity })
          .from(schema.productVariants)
          .where(sql`${schema.productVariants.id} in (${sql.join(order.items.filter((i) => i.variantId).map((i) => sql`${i.variantId}`), sql`, `)})`)
      : Promise.resolve([]),
    // Thumbnail per order line: the product's first image (same as the admin variant picker). Read-only.
    order.items.some((i) => i.variantId)
      ? db.query.productVariants.findMany({
          where: inArray(schema.productVariants.id, order.items.filter((i) => i.variantId).map((i) => i.variantId!)),
          columns: { id: true },
          with: { product: { columns: { id: true }, with: { images: { limit: 1, orderBy: (im, { asc }) => [asc(im.sortOrder), asc(im.id)], columns: { url: true } } } } },
        })
      : Promise.resolve([]),
  ]);
  const userName = new Map(historyUsers.map((u) => [u.id, u.name]));
  // Changes made from Discord (side table). Missing table (migration not applied yet) → none shown.
  const historySource = new Map(
    order.history.length
      ? await db
          .select({ id: schema.orderHistorySources.historyId, source: schema.orderHistorySources.source, actor: schema.orderHistorySources.actor })
          .from(schema.orderHistorySources)
          .where(inArray(schema.orderHistorySources.historyId, order.history.map((h) => h.id)))
          .then((rows) => rows.map((r) => [r.id, r] as const))
          .catch(() => [])
      : [],
  );
  const stock = new Map(stockRows.map((r) => [r.id, r.stock]));
  const images = new Map(imageRows.map((r) => [r.id, r.product.images[0]?.url ?? null]));
  const cur = s.currencyCode;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const trackUrl = `${site}/${order.locale}/orders/${order.orderNumber}?t=${orderToken(order.id)}`;
  const itemsText = order.items.map((i) => `• ${i.productNameAr} (${i.variantLabelAr ?? ""}) × ${i.quantity}`).join("\n");
  const waMsg = `مرحبا ${order.customerName} 👋\nمعك ${s.storeNameAr}. بنأكد طلبك رقم #${order.orderNumber}:\n${itemsText}\nالمجموع مع التوصيل: ${order.total} ₪ (الدفع عند الاستلام)\nالعنوان: ${addressLine(order, order.zone?.nameAr)}\nتأكد الطلب؟\nتتبع الطلب: ${trackUrl}`;
  const next = TRANSITIONS[order.status];

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={`${t("طلب", "Order")} #${order.orderNumber}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge color={STATUS_COLORS[order.status]}>{t(...STATUS_LABELS[order.status])}</Badge>
            <span>{formatDate(order.createdAt, locale)}</span>
            <span>· {t(...SOURCE_LABELS[order.source])}</span>
            {original && (
              <Link href={`/admin/orders/${original.id}`} className="link">
                · {t("تبديل للطلب", "Exchange of")} #{original.orderNumber}
              </Link>
            )}
          </span>
        }
        actions={
          <>
            <a href={waLink(order.phone, waMsg)} target="_blank" rel="noopener" className="inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-4 py-2 text-sm font-medium text-white hover:opacity-90">
              💬 {t("رسالة تأكيد واتساب", "WhatsApp confirmation")}
            </a>
            <Link href={`/admin/orders/${order.id}/print`} className="btn-secondary">
              🖨 {t("فاتورة / بوليصة", "Invoice / waybill")}
            </Link>
            {order.status === "delivered" && (
              <Link href={`/admin/orders/new?exchange=${order.id}`} className="btn-secondary">
                🔁 {t("طلب تبديل", "Exchange order")}
              </Link>
            )}
          </>
        }
      />
      {sp.saved && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">✓ {t("تم الحفظ", "Saved")}</p>}
      {sp.created && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">✓ {t("انعمل الطلب وانخصم من المخزن", "Order created and stock deducted")}</p>}
      {sp.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("ما زبط التغيير", "Change failed")}</p>}
      {order.customer?.isBlocked && (
        <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">
          ⚠ {t("هالزبون على القائمة السوداء", "This customer is blocklisted")}: {order.customer.blockReason}
        </p>
      )}
      {order.exchangeRequestedAt && (
        <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">🔁 {t("الزبون طلب تبديل", "Customer requested an exchange")} — {formatDate(order.exchangeRequestedAt, locale)}</p>
          <p className="mt-1 whitespace-pre-line">{order.exchangeRequestNote}</p>
          <div className="mt-3 flex gap-2">
            <Link href={`/admin/orders/new?exchange=${order.id}`} className="btn-primary px-3 py-1">
              {t("اعمل طلب التبديل", "Create exchange order")}
            </Link>
            <ActionForm action={updateOrderMeta}>
              <input type="hidden" name="id" value={order.id} />
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="clearExchange" value="1" />
              <button className="btn-secondary px-3 py-1">{t("تجاهل الطلب", "Dismiss")}</button>
            </ActionForm>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          <Card title={t("الأصناف", "Items")}>
            {isEditable(order.status) && isSentToBosta(order) && (
              <p role="note" className="mb-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                🔒 {t(...SENT_TO_BOSTA)}
              </p>
            )}
            {isEditable(order.status) && !isSentToBosta(order) ? (
              <ItemsEditor
                orderId={order.id}
                items={order.items
                  .filter((i) => i.variantId)
                  .map((i) => ({
                    variantId: i.variantId!,
                    qty: i.quantity,
                    nameAr: i.productNameAr,
                    nameEn: i.productNameEn,
                    labelAr: i.variantLabelAr ?? "",
                    labelEn: i.variantLabelEn ?? "",
                    unitPrice: i.unitPrice,
                    stock: stock.get(i.variantId!) ?? 0,
                    image: images.get(i.variantId!) ?? null,
                  }))}
              />
            ) : (
              <ul className="divide-y text-sm">
                {order.items.map((i) => (
                  <li key={i.id} className="flex justify-between gap-3 py-2">
                    {i.variantId && images.get(i.variantId) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={productImg(images.get(i.variantId), 96)} alt="" loading="lazy" className="h-12 w-9 shrink-0 rounded bg-neutral-100 object-cover" />
                    ) : (
                      <span className="h-12 w-9 shrink-0 rounded bg-neutral-100" />
                    )}
                    <span className="flex-1">
                      {locale === "ar" ? i.productNameAr : i.productNameEn}
                      <span className="block text-xs text-neutral-500">
                        {locale === "ar" ? i.variantLabelAr : i.variantLabelEn} · <span dir="ltr">{i.sku}</span>
                      </span>
                      {i.saleId && (
                        <span className="block text-xs text-accent">🏷️ {locale === "ar" ? i.saleNameAr || i.saleNameEn : i.saleNameEn || i.saleNameAr}</span>
                      )}
                    </span>
                    <span className="whitespace-nowrap text-end">
                      {i.quantity} × {formatPrice(i.unitPrice, cur, locale)}
                      {i.originalUnitPrice && Number(i.originalUnitPrice) > Number(i.unitPrice) && (
                        <span className="block text-xs text-neutral-400 line-through">{formatPrice(i.originalUnitPrice, cur, locale)}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <dl className="mt-4 space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <dt>{t("المجموع", "Subtotal")}</dt>
                <dd>{formatPrice(order.subtotal, cur, locale)}</dd>
              </div>
              {Number(order.discount) > 0 && (
                <div className="flex justify-between text-green-700">
                  <dt>
                    {t("الخصم", "Discount")} {order.couponCode && `(${order.couponCode})`}
                  </dt>
                  <dd>-{formatPrice(order.discount, cur, locale)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>{t("التوصيل", "Delivery")}</dt>
                <dd>{formatPrice(order.shippingFee, cur, locale)}</dd>
              </div>
              <div className="flex justify-between text-base font-bold">
                <dt>{t("المطلوب تحصيله", "To collect")}</dt>
                <dd>{formatPrice(order.total, cur, locale)}</dd>
              </div>
              {hasRole(user, "admin") && (
                <div className="flex justify-between text-xs text-neutral-500">
                  <dt>{t("ربح تقديري", "Est. profit")}</dt>
                  <dd>
                    {formatPrice(
                      order.items.reduce((sum, i) => sum + (Number(i.unitPrice) - Number(i.unitCost ?? 0)) * i.quantity, 0) - Number(order.discount),
                      cur,
                      locale,
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </Card>

          <Card title={t("السجل", "History")}>
            <ol className="space-y-2 text-sm">
              {order.history.map((h) => (
                <li key={h.id} className="flex flex-wrap gap-2">
                  <span className="text-xs text-neutral-500">{formatDate(h.createdAt, locale)}</span>
                  <Badge color={STATUS_COLORS[h.toStatus]}>{t(...STATUS_LABELS[h.toStatus])}</Badge>
                  {h.note && <span>{h.note}</span>}
                  {h.userId && <span className="text-xs text-neutral-400">— {userName.get(h.userId)}</span>}
                  {historySource.get(h.id)?.source === "discord" && (
                    <span className="text-xs text-neutral-400">
                      — Discord{historySource.get(h.id)?.actor ? `: ${historySource.get(h.id)?.actor}` : ""}
                    </span>
                  )}
                </li>
              ))}
            </ol>
            {exchanges.length > 0 && (
              <p className="mt-3 text-sm">
                🔁 {t("طلبات تبديل:", "Exchange orders:")}{" "}
                {exchanges.map((e) => (
                  <Link key={e.id} href={`/admin/orders/${e.id}`} className="link me-2">
                    #{e.orderNumber}
                  </Link>
                ))}
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title={t("تغيير الحالة", "Change status")}>
            {next.length ? (
              <ActionForm action={setOrderStatus} className="space-y-3">
                <input type="hidden" name="id" value={order.id} />
                <input type="hidden" name="locale" value={locale} />
                <select name="status" className="input">
                  {next.map((st) => (
                    <option key={st} value={st}>
                      {t(...STATUS_LABELS[st])}
                    </option>
                  ))}
                </select>
                <input name="note" placeholder={t("ملاحظة (بتوصل للزبون)", "Note (sent to customer)")} className="input" />
                <button className="btn-primary w-full">{t("تحديث الحالة", "Update status")}</button>
                <p className="text-xs text-neutral-500">{t("الإلغاء أو الرفض بيرجّع القطع للمخزن أوتوماتيك.", "Cancel / refused puts items back in stock automatically.")}</p>
              </ActionForm>
            ) : (
              <p className="text-sm text-neutral-500">{t("الطلب مغلق", "Order closed")}</p>
            )}
          </Card>

          <Card title={t("الزبون", "Customer")}>
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                {order.customerId ? (
                  <Link href={`/admin/customers/${order.customerId}`} className="link">
                    {order.customerName}
                  </Link>
                ) : (
                  order.customerName
                )}
              </p>
              <p dir="ltr" className="text-start">
                <a href={`tel:${order.phone}`}>{order.phone}</a>
                {order.altPhone && ` · ${order.altPhone}`}
              </p>
              <p>
                {[pick(order.zone ?? { nameAr: "", nameEn: "" }, "name", locale), cityArea(order)].filter(Boolean).join(" — ")}
              </p>
              <p>{order.address}</p>
              {!order.area && <p className="text-xs text-neutral-400">{t("طلب قديم: العنوان كامل بسطر واحد", "Older order: the whole address is on one line")}</p>}
              {order.customerNote && <p className="mt-2 rounded-lg bg-neutral-50 p-2">📝 {order.customerNote}</p>}
              <p className="pt-2 text-xs text-neutral-500">
                {t("عدد طلباته", "Orders")}: {customerStats[0]?.n ?? 0}
                {(customerStats[0]?.refused ?? 0) > 0 && <span className="text-red-600"> · {t("رفض استلام", "refused")}: {customerStats[0].refused}</span>}
              </p>
            </div>
          </Card>

          <Card title={t("التوصيل والتحصيل", "Shipping & COD")}>
            <ActionForm action={updateOrderMeta} className="space-y-2">
              <input type="hidden" name="id" value={order.id} />
              <input type="hidden" name="locale" value={locale} />
              <label className="block space-y-1 text-sm">
                <span>{t("رقم التتبع (بوسطة)", "Tracking number")}</span>
                <input name="shipmentTrackingNumber" defaultValue={order.shipmentTrackingNumber ?? ""} dir="ltr" className="input" />
              </label>
              <button className="btn-secondary w-full">{t("حفظ", "Save")}</button>
            </ActionForm>
            <div className="mt-4 border-t pt-4 text-sm">
              {order.codCollectedAt ? (
                <ActionForm action={updateOrderMeta} className="flex items-center justify-between gap-2">
                  <input type="hidden" name="id" value={order.id} />
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="codCollected" value="0" />
                  <span className="text-green-700">✓ {t("تم التحصيل", "Collected")} {formatDate(order.codCollectedAt, locale, false)}</span>
                  <button className="text-xs text-neutral-500 underline">{t("تراجع", "Undo")}</button>
                </ActionForm>
              ) : (
                <ActionForm action={updateOrderMeta}>
                  <input type="hidden" name="id" value={order.id} />
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="codCollected" value="1" />
                  <button className="btn-secondary w-full" disabled={order.status !== "delivered"}>
                    💵 {t("استلمت المبلغ من شركة التوصيل", "Cash received from courier")}
                  </button>
                </ActionForm>
              )}
            </div>
          </Card>

          <BostaOrderCard order={order} locale={locale} role={user.role} currency={cur} />

          <Card title={t("ملاحظة داخلية", "Internal note")}>
            <ActionForm action={updateOrderMeta} className="space-y-2">
              <input type="hidden" name="id" value={order.id} />
              <input type="hidden" name="locale" value={locale} />
              <textarea name="internalNote" defaultValue={order.internalNote ?? ""} rows={3} className="input" />
              <button className="btn-secondary w-full">{t("حفظ", "Save")}</button>
            </ActionForm>
          </Card>
        </div>
      </div>
    </div>
  );
}
