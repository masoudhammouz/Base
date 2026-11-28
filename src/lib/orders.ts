import "server-only";
import { createHmac } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { invalidate } from "./cache";
import { sendEmail } from "./email";
import { moveStock, OutOfStockError } from "./inventory";
import { evaluateCoupon, priceLines, shippingFee, type CartLine } from "./pricing";
import { getSettings } from "./settings";
import { money, normalizePhone, toNumber } from "./utils";

export type OrderStatus = (typeof schema.orderStatus.enumValues)[number];
export type OrderSource = (typeof schema.orderSource.enumValues)[number];

export const STATUS_LABELS: Record<OrderStatus, [string, string]> = {
  pending: ["جديد", "New"],
  confirmed: ["مؤكد", "Confirmed"],
  processing: ["قيد التجهيز", "Processing"],
  shipped: ["مع شركة التوصيل", "Shipped"],
  delivered: ["تم التسليم", "Delivered"],
  cancelled: ["ملغي", "Cancelled"],
  returned: ["مرتجع (رفض الاستلام)", "Returned (refused)"],
};

/** Allowed next statuses. */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "processing", "shipped", "cancelled"],
  confirmed: ["processing", "shipped", "cancelled", "pending"],
  processing: ["shipped", "cancelled", "confirmed"],
  shipped: ["delivered", "returned", "processing"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

/** Short token so a guest can open their order page without logging in. */
export function orderToken(orderId: number) {
  return createHmac("sha256", process.env.AUTH_SECRET ?? "dev").update(`order:${orderId}`).digest("base64url").slice(0, 16);
}

export class OrderError extends Error {
  constructor(
    public code: "empty" | "out_of_stock" | "zone" | "phone" | "coupon",
    public details?: unknown,
  ) {
    super(code);
  }
}

export type CreateOrderInput = {
  lines: CartLine[];
  name: string;
  phone: string;
  altPhone?: string | null;
  email?: string | null;
  zoneId: number;
  city?: string | null;
  address: string;
  note?: string | null;
  couponCode?: string | null;
  locale: string;
  source?: OrderSource;
  customerId?: number | null; // logged-in customer
  adminUserId?: string | null; // manual order
  extraDiscount?: number; // manual order only
  internalNote?: string | null;
  exchangeOfOrderId?: number | null;
};

export async function createOrder(input: CreateOrderInput) {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new OrderError("phone");
  const altPhone = input.altPhone ? normalizePhone(input.altPhone) : null;

  const zone = await db.query.shippingZones.findFirst({
    where: and(eq(schema.shippingZones.id, input.zoneId), eq(schema.shippingZones.isActive, true)),
  });
  if (!zone) throw new OrderError("zone");

  const { lines } = await priceLines(input.lines);
  if (!lines.length) throw new OrderError("empty");
  const short = lines.filter((l) => l.qty > l.available);
  if (short.length) throw new OrderError("out_of_stock", short.map((l) => ({ variantId: l.variantId, available: l.available })));

  const subtotal = lines.reduce((s, l) => s + toNumber(l.lineTotal), 0);
  let discount = Math.max(0, Math.min(subtotal, input.extraDiscount ?? 0));
  let couponId: number | null = null;
  let couponCode: string | null = null;
  let freeShipping = false;
  if (input.couponCode?.trim()) {
    const c = await evaluateCoupon(input.couponCode, subtotal);
    if (!c.ok) throw new OrderError("coupon", c.reason);
    discount = Math.min(subtotal, discount + c.discount);
    couponId = c.coupon.id;
    couponCode = c.coupon.code;
    freeShipping = c.freeShipping;
  }
  const fee = shippingFee(zone, subtotal - discount, freeShipping);
  const total = subtotal - discount + fee;

  const order = await db.transaction(async (tx) => {
    // Customer: logged-in account, else find/create by phone.
    let customerId = input.customerId ?? null;
    if (!customerId) {
      const existing = await tx.query.customers.findFirst({ where: eq(schema.customers.phone, phone) });
      if (existing) customerId = existing.id;
      else {
        const [c] = await tx
          .insert(schema.customers)
          .values({ name: input.name, phone })
          .returning({ id: schema.customers.id });
        customerId = c.id;
      }
    }

    if (couponId) {
      const [ok] = await tx
        .update(schema.coupons)
        .set({ usedCount: sql`${schema.coupons.usedCount} + 1` })
        .where(and(eq(schema.coupons.id, couponId), sql`(${schema.coupons.maxUses} is null or ${schema.coupons.usedCount} < ${schema.coupons.maxUses})`))
        .returning({ id: schema.coupons.id });
      if (!ok) throw new OrderError("coupon", "used_up");
    }

    const [o] = await tx
      .insert(schema.orders)
      .values({
        customerId,
        customerName: input.name,
        phone,
        altPhone,
        shippingZoneId: zone.id,
        city: input.city || null,
        address: input.address,
        customerNote: input.note || null,
        internalNote: input.internalNote || null,
        subtotal: money(subtotal),
        shippingFee: money(fee),
        discount: money(discount),
        total: money(total),
        locale: input.locale === "en" ? "en" : "ar",
        source: input.source ?? "website",
        couponId,
        couponCode,
        exchangeOfOrderId: input.exchangeOfOrderId ?? null,
      })
      .returning();

    for (const l of lines) {
      await tx.insert(schema.orderItems).values({
        orderId: o.id,
        variantId: l.variantId,
        productNameAr: l.nameAr,
        productNameEn: l.nameEn,
        variantLabelAr: l.labelAr,
        variantLabelEn: l.labelEn,
        sku: l.sku,
        unitPrice: l.unitPrice,
        unitCost: l.unitCost,
        quantity: l.qty,
        lineTotal: l.lineTotal,
      });
      await moveStock(tx, { variantId: l.variantId, delta: -l.qty, type: "sale", orderId: o.id, userId: input.adminUserId ?? null });
      await tx
        .update(schema.products)
        .set({ salesCount: sql`${schema.products.salesCount} + ${l.qty}` })
        .where(eq(schema.products.id, l.productId));
    }

    await tx.insert(schema.orderStatusHistory).values({ orderId: o.id, toStatus: "pending", userId: input.adminUserId ?? null, note: input.source && input.source !== "website" ? input.source : null });
    await tx.insert(schema.customerNotifications).values({
      customerId: customerId!,
      orderId: o.id,
      titleAr: `استلمنا طلبك #${o.orderNumber}`,
      titleEn: `We received your order #${o.orderNumber}`,
      bodyAr: "رح نتواصل معك قريباً لتأكيد الطلب.",
      bodyEn: "We'll contact you soon to confirm it.",
    });
    return o;
  }).catch((e) => {
    if (e instanceof OutOfStockError) throw new OrderError("out_of_stock", [{ variantId: e.variantId, available: e.available }]);
    throw e;
  });

  invalidate("catalog");
  void notifyNewOrder(order.id);
  return { order, token: orderToken(order.id) };
}

/** Change status; cancelling/returning puts the items back in stock. */
export async function changeOrderStatus(orderId: number, to: OrderStatus, opts: { userId?: string | null; note?: string | null; force?: boolean } = {}) {
  const result = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(schema.orders).where(eq(schema.orders.id, orderId)).for("update");
    if (!order) throw new Error("Order not found");
    if (order.status === to) return order;
    if (!opts.force && !TRANSITIONS[order.status].includes(to)) throw new Error(`Cannot go from ${order.status} to ${to}`);

    if (to === "cancelled" || to === "returned") {
      const items = await tx.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, orderId));
      for (const it of items) {
        if (!it.variantId) continue;
        await moveStock(tx, { variantId: it.variantId, delta: it.quantity, type: to === "cancelled" ? "cancel" : "return", orderId, userId: opts.userId });
        await tx.execute(
          sql`update ${schema.products} set sales_count = greatest(0, sales_count - ${it.quantity}) where id = (select product_id from ${schema.productVariants} where id = ${it.variantId})`,
        );
      }
    }

    const patch: Partial<typeof schema.orders.$inferInsert> = { status: to };
    if (to === "delivered") patch.deliveredAt = new Date();
    const [updated] = await tx.update(schema.orders).set(patch).where(eq(schema.orders.id, orderId)).returning();
    await tx.insert(schema.orderStatusHistory).values({ orderId, fromStatus: order.status, toStatus: to, note: opts.note ?? null, userId: opts.userId ?? null });

    if (order.customerId) {
      const [ar, en] = STATUS_LABELS[to];
      await tx.insert(schema.customerNotifications).values({
        customerId: order.customerId,
        orderId,
        titleAr: `طلبك #${order.orderNumber}: ${ar}`,
        titleEn: `Order #${order.orderNumber}: ${en}`,
        bodyAr: opts.note ?? null,
        bodyEn: opts.note ?? null,
      });
    }
    return updated;
  });
  invalidate("catalog");
  void emailStatus(result.id);
  return result;
}

async function notifyNewOrder(orderId: number) {
  try {
    const s = await getSettings();
    const o = await db.query.orders.findFirst({ where: eq(schema.orders.id, orderId), with: { customer: true } });
    if (!o) return;
    if (s.email) {
      await sendEmail(s.email, `طلب جديد #${o.orderNumber} — ${o.total}`, `<p dir="rtl">طلب جديد من ${o.customerName} (${o.phone}) بقيمة ${o.total}.</p>`);
    }
    if (o.customer?.email) {
      await sendEmail(
        o.customer.email,
        `${s.storeNameAr}: استلمنا طلبك #${o.orderNumber}`,
        `<div dir="rtl" style="font-family:sans-serif"><p>شكراً ${o.customerName}! استلمنا طلبك رقم <b>#${o.orderNumber}</b> بقيمة ${o.total}.</p><p>رح نتواصل معك لتأكيده.</p></div>`,
      );
    }
  } catch (e) {
    console.error("notifyNewOrder", e);
  }
}

async function emailStatus(orderId: number) {
  try {
    const s = await getSettings();
    const o = await db.query.orders.findFirst({ where: eq(schema.orders.id, orderId), with: { customer: true } });
    if (!o?.customer?.email) return;
    const [ar] = STATUS_LABELS[o.status];
    await sendEmail(o.customer.email, `${s.storeNameAr}: طلبك #${o.orderNumber} — ${ar}`, `<p dir="rtl">حالة طلبك رقم #${o.orderNumber} صارت: <b>${ar}</b>.</p>`);
  } catch (e) {
    console.error("emailStatus", e);
  }
}
