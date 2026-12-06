import "server-only";
import { createHmac } from "node:crypto";
import { after } from "next/server";
import { and, eq, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { invalidate } from "./cache";
import { escapeHtml, sendEmail } from "./email";
import { moveStock, OutOfStockError } from "./inventory";
import { evaluateCoupon, priceLines, shippingFee, type CartLine } from "./pricing";
import { getSettings } from "./settings";
import { authSecret } from "./session";
import { discordNotifyNewOrder } from "./discord/orders";
import { money, normalizePhone, toNumber } from "./utils";
import { storeLocale } from "@/i18n/routing";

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

export const STATUS_COLORS: Record<OrderStatus, "amber" | "blue" | "green" | "red" | "gray"> = {
  pending: "amber",
  confirmed: "blue",
  processing: "blue",
  shipped: "blue",
  delivered: "green",
  cancelled: "gray",
  returned: "red",
};

export const SOURCE_LABELS: Record<OrderSource, [string, string]> = {
  website: ["الموقع", "Website"],
  instagram: ["إنستغرام", "Instagram"],
  whatsapp: ["واتساب", "WhatsApp"],
  other: ["أخرى", "Other"],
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
  // No "dev" fallback: without AUTH_SECRET anyone could compute an order link.
  return createHmac("sha256", authSecret()).update(`order:${orderId}`).digest("base64url").slice(0, 16);
}

export class OrderError extends Error {
  constructor(
    public code: "empty" | "out_of_stock" | "zone" | "phone" | "coupon" | "pending",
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
  /** Neighbourhood / area. Forms require it (src/lib/address.ts); optional here for imports. */
  area?: string | null;
  /** Address details (street, building, landmark). */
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
  /** Bosta area / sub-area chosen at checkout (only when Bosta checkout is on). */
  bostaAreaId?: number | null;
  bostaSubAreaId?: number | null;
  /** Website checkout: refuse when this phone already has this many "pending" orders. */
  maxPendingPerPhone?: number;
};

/** Website checkout: true when this phone, or the signed-in account, belongs to a blocked customer. */
export async function isBlockedBuyer(phone: string | null, customerId: number | null): Promise<boolean> {
  const C = schema.customers;
  const who = [phone ? eq(C.phone, phone) : undefined, customerId ? eq(C.id, customerId) : undefined].filter((w) => w !== undefined);
  if (!who.length) return false;
  const row = await db.query.customers.findFirst({ where: and(eq(C.isBlocked, true), or(...who)), columns: { id: true } });
  return !!row;
}

export async function createOrder(input: CreateOrderInput) {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new OrderError("phone");
  const altPhone = input.altPhone?.trim() ? normalizePhone(input.altPhone) : null;
  if (input.altPhone?.trim() && !altPhone) throw new OrderError("phone", "altPhone");

  const zone = await db.query.shippingZones.findFirst({
    where: and(eq(schema.shippingZones.id, input.zoneId), eq(schema.shippingZones.isActive, true)),
  });
  if (!zone) throw new OrderError("zone");

  const { lines } = await priceLines(input.lines);
  if (!lines.length) throw new OrderError("empty");
  // Size assistant analytics: variant → recommended size (from the cart).
  const assisted = new Map(input.lines.filter((l) => l.sizeRecommended).map((l) => [l.variantId, String(l.sizeRecommended).slice(0, 20)]));
  const short = lines.filter((l) => l.qty > l.available);
  if (short.length) throw new OrderError("out_of_stock", short.map((l) => ({ variantId: l.variantId, available: l.available })));

  const subtotal = lines.reduce((s, l) => s + toNumber(l.lineTotal), 0);
  let discount = Math.max(0, Math.min(subtotal, input.extraDiscount ?? 0));
  let couponId: number | null = null;
  let couponCode: string | null = null;
  let couponPerPhone: number | null = null;
  let couponDiscount = 0;
  let freeShipping = false;
  if (input.couponCode?.trim()) {
    const c = await evaluateCoupon(input.couponCode, lines);
    if (!c.ok) throw new OrderError("coupon", c.reason);
    couponDiscount = Math.min(subtotal, c.discount);
    discount = Math.min(subtotal, discount + c.discount);
    couponId = c.coupon.id;
    couponCode = c.coupon.code;
    couponPerPhone = c.coupon.maxUsesPerPhone;
    freeShipping = c.freeShipping;
  }
  const fee = shippingFee(zone, subtotal - discount, freeShipping);
  const total = subtotal - discount + fee;

  const order = await db.transaction(async (tx) => {
    if (input.maxPendingPerPhone) {
      // One checkout per phone at a time (lock ends with the transaction), so two orders sent
      // together can't both pass the count.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`order-phone:${phone}`}))`);
      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.orders)
        .where(and(eq(schema.orders.phone, phone), eq(schema.orders.status, "pending")));
      if (n >= input.maxPendingPerPhone) throw new OrderError("pending");
    }
    // The signed-in account sees this order in "My orders". Never matched by phone:
    // a guest order stays out of every account. An exchange follows its original order.
    let accountCustomerId = input.customerId ?? null;
    if (!accountCustomerId && input.exchangeOfOrderId) {
      const [orig] = await tx
        .select({ a: schema.orders.accountCustomerId })
        .from(schema.orders)
        .where(eq(schema.orders.id, input.exchangeOfOrderId));
      accountCustomerId = orig?.a ?? null;
    }
    // Customer record (admin: customer list & history): logged-in account, else find/create by phone.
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

    if (couponId && couponPerPhone) {
      // Per-phone limit, under the same per-phone lock as above (taken again here for manual orders).
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`order-phone:${phone}`}))`);
      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.orders)
        .where(and(eq(schema.orders.couponId, couponId), eq(schema.orders.phone, phone), ne(schema.orders.status, "cancelled")));
      if (n >= couponPerPhone) throw new OrderError("coupon", "used_up");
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
        accountCustomerId,
        customerName: input.name,
        phone,
        altPhone,
        shippingZoneId: zone.id,
        city: input.city?.trim() || null,
        area: input.area?.trim() || null,
        address: input.address.trim(),
        customerNote: input.note || null,
        internalNote: input.internalNote || null,
        subtotal: money(subtotal),
        shippingFee: money(fee),
        discount: money(discount),
        couponDiscount: money(couponDiscount),
        total: money(total),
        locale: storeLocale(input.locale),
        source: input.source ?? "website",
        couponId,
        couponCode,
        exchangeOfOrderId: input.exchangeOfOrderId ?? null,
        bostaAreaId: input.bostaAreaId ?? null,
        bostaSubAreaId: input.bostaSubAreaId ?? null,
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
        originalUnitPrice: l.regularPrice,
        saleId: l.sale?.id ?? null,
        saleNameAr: l.sale?.nameAr ?? null,
        saleNameEn: l.sale?.nameEn ?? null,
        unitCost: l.unitCost,
        quantity: l.qty,
        lineTotal: l.lineTotal,
        sizeAssistantUsed: !!assisted.get(l.variantId),
        sizeRecommended: assisted.get(l.variantId) || null,
      });
      await moveStock(tx, { variantId: l.variantId, delta: -l.qty, type: "sale", orderId: o.id, userId: input.adminUserId ?? null });
      await tx
        .update(schema.products)
        .set({ salesCount: sql`${schema.products.salesCount} + ${l.qty}` })
        .where(eq(schema.products.id, l.productId));
    }

    await tx.insert(schema.orderStatusHistory).values({ orderId: o.id, toStatus: "pending", userId: input.adminUserId ?? null, note: input.source && input.source !== "website" ? input.source : null });
    if (accountCustomerId) {
      await tx.insert(schema.customerNotifications).values({
        customerId: accountCustomerId,
        orderId: o.id,
        titleAr: `استلمنا طلبك #${o.orderNumber}`,
        titleEn: `We received your order #${o.orderNumber}`,
        bodyAr: "رح نتواصل معك قريباً لتأكيد الطلب.",
        bodyEn: "We'll contact you soon to confirm it.",
      });
    }
    return o;
  }).catch((e) => {
    if (e instanceof OutOfStockError) throw new OrderError("out_of_stock", [{ variantId: e.variantId, available: e.available }]);
    throw e;
  });

  invalidate("catalog");
  inBackground(() => notifyNewOrder(order.id));
  // Discord (optional): off without its env vars; a failure is only logged.
  inBackground(() => discordNotifyNewOrder(order.id));
  return { order, token: orderToken(order.id) };
}

/** A status change made outside the admin panel (e.g. Discord): saved next to the history entry. */
export type HistoryVia = { source: "discord"; actor?: string | null };

/** Change status; cancelling/returning puts the items back in stock. */
export async function changeOrderStatus(
  orderId: number,
  to: OrderStatus,
  opts: { userId?: string | null; note?: string | null; force?: boolean; via?: HistoryVia } = {},
) {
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
    const [h] = await tx
      .insert(schema.orderStatusHistory)
      .values({ orderId, fromStatus: order.status, toStatus: to, note: opts.note ?? null, userId: opts.userId ?? null })
      .returning({ id: schema.orderStatusHistory.id });
    if (opts.via) await tx.insert(schema.orderHistorySources).values({ historyId: h.id, source: opts.via.source, actor: opts.via.actor?.slice(0, 160) ?? null });

    if (order.accountCustomerId) {
      const [ar, en] = STATUS_LABELS[to];
      await tx.insert(schema.customerNotifications).values({
        customerId: order.accountCustomerId,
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
  inBackground(() => emailStatus(result.id));
  return result;
}

/**
 * Emails go out after the response, without slowing the checkout. after() keeps the
 * serverless function alive until they're sent (a bare `void promise` can be frozen
 * on Vercel once the response is out, so the email silently never leaves).
 * Errors are caught inside the senders: a failed email never affects the order.
 */
function inBackground(task: () => Promise<void>) {
  try {
    after(task);
  } catch {
    void task(); // outside a request (scripts)
  }
}

/** Email of the account that placed the order (guest orders: none, never matched by phone). */
async function accountEmail(accountCustomerId: number | null | undefined) {
  if (!accountCustomerId) return null;
  const c = await db.query.customers.findFirst({ where: eq(schema.customers.id, accountCustomerId), columns: { email: true } });
  return c?.email ?? null;
}

async function notifyNewOrder(orderId: number) {
  try {
    const s = await getSettings();
    const o = await db.query.orders.findFirst({ where: eq(schema.orders.id, orderId) });
    if (!o) return;
    const customerEmail = await accountEmail(o.accountCustomerId);
    if (s.email) {
      await sendEmail(s.email, `طلب جديد #${o.orderNumber} — ${o.total}`, `<p dir="rtl">طلب جديد من ${escapeHtml(o.customerName)} (${escapeHtml(o.phone)}) بقيمة ${escapeHtml(o.total)}.</p>`);
    }
    if (customerEmail) {
      await sendEmail(
        customerEmail,
        `${s.storeNameAr}: استلمنا طلبك #${o.orderNumber}`,
        `<div dir="rtl" style="font-family:sans-serif"><p>شكراً ${escapeHtml(o.customerName)}! استلمنا طلبك رقم <b>#${o.orderNumber}</b> بقيمة ${escapeHtml(o.total)}.</p><p>رح نتواصل معك لتأكيده.</p></div>`,
      );
    }
  } catch (e) {
    console.error("notifyNewOrder", e);
  }
}

async function emailStatus(orderId: number) {
  try {
    const s = await getSettings();
    const o = await db.query.orders.findFirst({ where: eq(schema.orders.id, orderId) });
    const customerEmail = await accountEmail(o?.accountCustomerId);
    if (!o || !customerEmail) return;
    const [ar] = STATUS_LABELS[o.status];
    await sendEmail(customerEmail, `${s.storeNameAr}: طلبك #${o.orderNumber} — ${ar}`, `<p dir="rtl">حالة طلبك رقم #${o.orderNumber} صارت: <b>${ar}</b>.</p>`);
  } catch (e) {
    console.error("emailStatus", e);
  }
}

const EDITABLE: OrderStatus[] = ["pending", "confirmed", "processing"];
export function isEditable(status: OrderStatus) {
  return EDITABLE.includes(status);
}

/**
 * Sent to Bosta (or being sent): items, quantities and amount are locked. An edit
 * here wouldn't reach Bosta, so the cash it collects would be wrong.
 */
export function isSentToBosta(order: { bostaOrderId: string | null; bostaSentAt: Date | null }) {
  return !!order.bostaOrderId || !!order.bostaSentAt;
}

export class OrderSentToBostaError extends Error {
  constructor() {
    super("Order was sent to Bosta; items can't be edited");
  }
}

/**
 * Replace the items of an order that hasn't shipped yet.
 * Stock is adjusted by the difference only. Existing lines keep their price.
 */
export async function updateOrderItems(orderId: number, wanted: CartLine[], userId: string) {
  const clean = new Map<number, number>();
  for (const l of wanted) if (l.qty > 0) clean.set(l.variantId, Math.min(99, (clean.get(l.variantId) ?? 0) + l.qty));
  if (!clean.size) throw new OrderError("empty");

  await db.transaction(async (tx) => {
    const [order] = await tx.select().from(schema.orders).where(eq(schema.orders.id, orderId)).for("update");
    if (!order || !isEditable(order.status)) throw new Error("Order can't be edited");
    if (isSentToBosta(order)) throw new OrderSentToBostaError();
    const current = await tx.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, orderId));
    const currentQty = new Map<number, number>();
    for (const it of current) if (it.variantId) currentQty.set(it.variantId, (currentQty.get(it.variantId) ?? 0) + it.quantity);

    const { lines } = await priceLines([...clean].map(([variantId, qty]) => ({ variantId, qty })));
    const byVariant = new Map(lines.map((l) => [l.variantId, l]));

    // Stock: apply the difference per variant.
    const all = new Set([...currentQty.keys(), ...clean.keys()]);
    for (const vid of all) {
      const diff = (clean.get(vid) ?? 0) - (currentQty.get(vid) ?? 0);
      if (diff !== 0) {
        await moveStock(tx, { variantId: vid, delta: -diff, type: diff > 0 ? "sale" : "cancel", orderId, userId, note: "تعديل الطلب / order edit" });
        await tx.execute(
          sql`update ${schema.products} set sales_count = greatest(0, sales_count + ${diff}) where id = (select product_id from ${schema.productVariants} where id = ${vid})`,
        );
      }
    }

    await tx.delete(schema.orderItems).where(eq(schema.orderItems.orderId, orderId));
    let subtotal = 0;
    for (const [vid, qty] of clean) {
      const old = current.find((c) => c.variantId === vid);
      const l = byVariant.get(vid);
      if (!old && !l) continue;
      const unit = old?.unitPrice ?? l!.unitPrice;
      const lineTotal = toNumber(unit) * qty;
      subtotal += lineTotal;
      await tx.insert(schema.orderItems).values({
        orderId,
        variantId: vid,
        productNameAr: old?.productNameAr ?? l!.nameAr,
        productNameEn: old?.productNameEn ?? l!.nameEn,
        variantLabelAr: old?.variantLabelAr ?? l!.labelAr,
        variantLabelEn: old?.variantLabelEn ?? l!.labelEn,
        sku: old?.sku ?? l!.sku,
        unitPrice: unit,
        // Existing lines keep their sale snapshot; new lines get today's sale.
        originalUnitPrice: old ? old.originalUnitPrice : l!.regularPrice,
        saleId: old ? old.saleId : (l!.sale?.id ?? null),
        saleNameAr: old ? old.saleNameAr : (l!.sale?.nameAr ?? null),
        saleNameEn: old ? old.saleNameEn : (l!.sale?.nameEn ?? null),
        unitCost: old?.unitCost ?? l?.unitCost ?? null,
        quantity: qty,
        lineTotal: money(lineTotal),
      });
    }
    const discount = Math.min(subtotal, toNumber(order.discount));
    await tx
      .update(schema.orders)
      .set({ subtotal: money(subtotal), discount: money(discount), total: money(subtotal - discount + toNumber(order.shippingFee)) })
      .where(eq(schema.orders.id, orderId));
    await tx.insert(schema.orderStatusHistory).values({ orderId, fromStatus: order.status, toStatus: order.status, note: "تعديل الأصناف / items edited", userId });
  }).catch((e) => {
    if (e instanceof OutOfStockError) throw new OrderError("out_of_stock", [{ variantId: e.variantId, available: e.available }]);
    throw e;
  });
  invalidate("catalog");
}

/** Put exchanged (returned) items of the original order back in stock. */
export async function restockExchangeReturn(originalOrderId: number, items: { orderItemId: number; qty: number }[], userId: string) {
  return db.transaction(async (tx) => {
    let value = 0;
    for (const r of items) {
      const [it] = await tx.select().from(schema.orderItems).where(and(eq(schema.orderItems.id, r.orderItemId), eq(schema.orderItems.orderId, originalOrderId)));
      if (!it?.variantId) continue;
      const qty = Math.max(0, Math.min(it.quantity, r.qty));
      if (!qty) continue;
      value += toNumber(it.unitPrice) * qty;
      await moveStock(tx, { variantId: it.variantId, delta: qty, type: "return", orderId: originalOrderId, userId, note: "تبديل / exchange" });
    }
    return value;
  });
}
