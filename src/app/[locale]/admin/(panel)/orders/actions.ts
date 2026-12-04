"use server";

import { revalidatePath } from "next/cache";
import { addressFields } from "@/lib/address";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { changeOrderStatus, createOrder, OrderError, OrderSentToBostaError, restockExchangeReturn, updateOrderItems, type OrderStatus } from "@/lib/orders";
import { toNumber } from "@/lib/utils";
import { autoSendToBosta } from "@/lib/bosta/orders";

const loc = (fd: FormData) => (fd.get("locale") === "en" ? "en" : "ar");
const back = (fd: FormData, id: number, q = "") => redirect(`/${loc(fd)}/admin/orders/${id}${q}`);

export async function setOrderStatus(fd: FormData) {
  const user = await requireUser("staff");
  const id = Number(fd.get("id"));
  const to = String(fd.get("status")) as OrderStatus;
  const note = String(fd.get("note") ?? "").trim().slice(0, 500) || null;
  if (!schema.orderStatus.enumValues.includes(to)) back(fd, id, "?error=status");
  try {
    await changeOrderStatus(id, to, { userId: user.id, note });
  } catch (e) {
    console.error(e);
    back(fd, id, "?error=status");
  }
  // Bosta (when configured): send confirmed orders automatically; failures are saved on the order.
  if (to === "confirmed") await autoSendToBosta(id);
  revalidatePath("/[locale]/admin/(panel)/orders", "layout");
  back(fd, id, "?saved=1");
}

export async function updateOrderMeta(fd: FormData) {
  await requireUser("staff");
  const id = Number(fd.get("id"));
  const patch: Partial<typeof schema.orders.$inferInsert> = {};
  if (fd.has("internalNote")) patch.internalNote = String(fd.get("internalNote")).slice(0, 2000) || null;
  if (fd.has("shipmentTrackingNumber")) {
    patch.shipmentTrackingNumber = String(fd.get("shipmentTrackingNumber")).trim().slice(0, 120) || null;
    patch.shipmentProvider = patch.shipmentTrackingNumber ? "manual" : null;
  }
  if (fd.get("codCollected") === "1") {
    patch.codCollectedAt = new Date();
    patch.paymentStatus = "paid";
  }
  if (fd.get("codCollected") === "0") {
    patch.codCollectedAt = null;
    patch.paymentStatus = "unpaid";
  }
  if (fd.get("clearExchange") === "1") {
    patch.exchangeRequestedAt = null;
    patch.exchangeRequestNote = null;
  }
  await db.update(schema.orders).set(patch).where(eq(schema.orders.id, id));
  revalidatePath("/[locale]/admin/(panel)/orders", "layout");
  back(fd, id, "?saved=1");
}

const OrderItemsSchema = z.object({
  orderId: z.number().int().positive(),
  // qty above 99 is clamped to 99 by updateOrderItems (as before); zod only refuses junk.
  items: z.array(z.object({ variantId: z.number().int().positive(), qty: z.number().int().min(1).max(9999) })).min(1).max(100),
  locale: z.string().max(5),
});

export async function saveOrderItems(orderId: number, items: { variantId: number; qty: number }[], locale: string) {
  const user = await requireUser("staff");
  const parsed = OrderItemsSchema.safeParse({ orderId, items, locale });
  if (!parsed.success) return { error: "failed" as const };
  try {
    await updateOrderItems(parsed.data.orderId, parsed.data.items, user.id);
  } catch (e) {
    if (e instanceof OrderSentToBostaError) return { error: "bosta" as const };
    if (e instanceof OrderError) return { error: e.code };
    console.error(e);
    return { error: "failed" };
  }
  revalidatePath("/[locale]/admin/(panel)/orders", "layout");
  redirect(`/${locale === "en" ? "en" : "ar"}/admin/orders/${orderId}?saved=1`);
}

const ManualSchema = z.object({
  name: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(6).max(32),
  altPhone: z.string().trim().max(32).optional(),
  zoneId: z.number().int().positive(),
  // Same required address as checkout (city, area, details ≥ 5).
  ...addressFields,
  note: z.string().trim().max(1000).optional(),
  internalNote: z.string().trim().max(1000).optional(),
  source: z.enum(["website", "instagram", "whatsapp", "other"]),
  couponCode: z.string().trim().max(40).optional(),
  extraDiscount: z.number().min(0).max(100000).default(0),
  lines: z.array(z.object({ variantId: z.number().int(), qty: z.number().int().min(1).max(99) })).min(1).max(100),
  exchangeOfOrderId: z.number().int().nullable().optional(),
  returnItems: z.array(z.object({ orderItemId: z.number().int(), qty: z.number().int().min(0).max(99) })).optional(),
  locale: z.enum(["ar", "en"]),
});

export async function createManualOrder(input: z.infer<typeof ManualSchema>) {
  const user = await requireUser("staff");
  const parsed = ManualSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" as const, fields: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))] };
  const d = parsed.data;

  // Exchange: value of the returned items is credited as a discount.
  let returnedValue = 0;
  if (d.exchangeOfOrderId && d.returnItems?.length) {
    const items = await db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, d.exchangeOfOrderId));
    for (const r of d.returnItems) {
      const it = items.find((i) => i.id === r.orderItemId);
      if (it) returnedValue += toNumber(it.unitPrice) * Math.min(it.quantity, r.qty);
    }
  }

  let orderId: number;
  try {
    const { order } = await createOrder({
      lines: d.lines,
      name: d.name,
      phone: d.phone,
      altPhone: d.altPhone,
      zoneId: d.zoneId,
      city: d.city,
      area: d.area,
      address: d.address,
      note: d.note,
      internalNote: d.internalNote || (d.exchangeOfOrderId ? `تبديل للطلب / exchange of #${d.exchangeOfOrderId}` : null),
      couponCode: d.couponCode,
      extraDiscount: d.extraDiscount + returnedValue,
      locale: d.locale,
      source: d.source,
      adminUserId: user.id,
      exchangeOfOrderId: d.exchangeOfOrderId ?? null,
    });
    orderId = order.id;
  } catch (e) {
    if (e instanceof OrderError) return { error: e.code };
    console.error(e);
    return { error: "failed" as const };
  }

  if (d.exchangeOfOrderId && d.returnItems?.length) {
    await restockExchangeReturn(d.exchangeOfOrderId, d.returnItems, user.id);
    await db
      .update(schema.orders)
      .set({ exchangeRequestedAt: null })
      .where(and(eq(schema.orders.id, d.exchangeOfOrderId)));
  }
  revalidatePath("/[locale]/admin/(panel)/orders", "layout");
  redirect(`/${d.locale}/admin/orders/${orderId}?created=1`);
}
