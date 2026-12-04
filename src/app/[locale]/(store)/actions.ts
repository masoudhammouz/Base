"use server";

import { redirect } from "next/navigation";
import { addressFields } from "@/lib/address";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { createCustomerSession, destroyCustomerSession, getCurrentCustomer } from "@/lib/customer-auth";
import { hashPassword } from "@/lib/auth";
import { checkCustomerLogin } from "@/lib/login-guard";
import { createOrder, isBlockedBuyer, OrderError, orderToken } from "@/lib/orders";
import { getBostaCheckoutLocations, resolveBostaCheckoutLocation } from "@/lib/bosta/checkout";
import { evaluateCoupon, priceLines, type PricedLine } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { bestSale, getRunningSales } from "@/lib/sales";
import { normalizePhone } from "@/lib/utils";
import { clientIp, hitLimit } from "@/lib/rate-limit";
import { checkCartLimits, MAX_PENDING_PER_PHONE } from "@/lib/order-limits";
import type { ActionState } from "@/lib/action-types";

/* ───────────── Rate limiting (in the database: shared by all server instances) ───────────── */

async function limited(bucket: string, max: number, windowMs: number) {
  return hitLimit(`${bucket}:${await clientIp()}`, max, windowMs);
}

/* ───────────── Search ───────────── */

export async function searchSuggest(q: string) {
  const term = String(q ?? "").trim().slice(0, 60);
  if (term.length < 2) return [];
  // Public DB query on every keystroke: generous per-IP limit (many phones share one IP).
  if (await limited("search", 120, 60_000)) return [];
  const p = schema.products;
  const [rows, rules] = await Promise.all([
    db
    .select({
      id: p.id,
      categoryId: p.categoryId,
      slug: p.slug,
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      price: p.price,
      image: sql<string | null>`(select url from ${schema.productImages} i where i.product_id = ${qcol(p)} order by i.sort_order, i.id limit 1)`,
    })
    .from(p)
    .where(and(eq(p.status, "active"), or(ilike(p.nameAr, `%${term}%`), ilike(p.nameEn, `%${term}%`))))
    .orderBy(desc(p.salesCount))
    .limit(6),
    getRunningSales(),
  ]);
  return rows.map(({ id, categoryId, ...r }) => {
    const best = bestSale(rules, id, categoryId, Number(r.price));
    return { ...r, price: best ? best.price.toFixed(2) : r.price, regularPrice: r.price };
  });
}

/* ───────────── Cart ───────────── */

const LinesSchema = z
  .array(
    z.object({
      variantId: z.number().int().positive(),
      qty: z.number().int().min(1).max(99),
      // Analytics only (size assistant); anything odd is dropped, never an error.
      sizeRecommended: z.string().trim().max(20).optional().catch(undefined),
    }),
  )
  .max(100);

/** null = too many requests: the browser keeps the cart as it is (checkout re-prices on the server anyway). */
export async function refreshCart(lines: { variantId: number; qty: number }[]): Promise<PricedLine[] | null> {
  if (await limited("cart", 120, 60_000)) return null;
  const parsed = LinesSchema.safeParse(lines);
  if (!parsed.success) return [];
  return (await priceLines(parsed.data)).lines;
}

/** Validates a coupon against the cart, re-priced here (sale prices, excluded sale items). */
export async function checkCoupon(code: string, cartLines: { variantId: number; qty: number }[]) {
  if (await limited("coupon", 20, 60_000)) return { ok: false as const, reason: "rate" as const };
  const parsed = LinesSchema.safeParse(cartLines);
  if (!parsed.success) return { ok: false as const, reason: "not_found" as const };
  const { lines } = await priceLines(parsed.data);
  const r = await evaluateCoupon(String(code).slice(0, 40), lines);
  if (!r.ok) return { ok: false as const, reason: r.reason, minOrder: r.minOrder };
  return { ok: true as const, code: r.coupon.code, discount: r.discount, freeShipping: r.freeShipping };
}

/* ───────────── Checkout ───────────── */

const CheckoutSchema = z.object({
  lines: LinesSchema.min(1),
  name: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(6).max(32),
  altPhone: z.string().trim().max(32).optional(),
  email: z.string().trim().max(160).optional(),
  zoneId: z.number().int().positive(),
  // Delivery address: city, area and details are required (src/lib/address.ts).
  ...addressFields,
  note: z.string().trim().max(1000).optional(),
  couponCode: z.string().trim().max(40).optional(),
  saveAddress: z.boolean().optional(),
  locale: z.enum(["ar", "en"]),
  /** Bosta checkout: the chosen sub-area (zone, city and neighbourhood are then set on the server). */
  bostaSubAreaId: z.number().int().positive().optional(),
});

export type CheckoutResult =
  | { ok: true; url: string }
  | { ok: false; error: "invalid" | "phone" | "zone" | "empty" | "coupon" | "out_of_stock" | "rate" | "limit" | "pending" | "blocked"; details?: unknown };

export async function placeOrder(input: z.infer<typeof CheckoutSchema>): Promise<CheckoutResult> {
  if (await limited("order", 8, 10 * 60_000)) return { ok: false, error: "rate" };
  const parsed = CheckoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", details: parsed.error.issues.map((i) => i.path[0]) };
  const d = parsed.data;
  // Fake orders take stock: max pieces per variant / per order (src/lib/order-limits.ts).
  const overLimit = checkCartLimits(d.lines);
  if (overLimit) return { ok: false, error: "limit", details: overLimit };
  const customer = await getCurrentCustomer();

  // Blocked customer (by this phone, or the signed-in account): a neutral "no", nothing else.
  if (await isBlockedBuyer(normalizePhone(d.phone), customer?.id ?? null)) return { ok: false, error: "blocked" };

  // Bosta checkout: the chosen sub-area decides zone (price), city (= area name) and
  // neighbourhood (= sub-area name). What the browser sent for those is ignored.
  let bosta: { bostaAreaId: number; bostaSubAreaId: number } | null = null;
  if (await getBostaCheckoutLocations()) {
    const loc = d.bostaSubAreaId ? await resolveBostaCheckoutLocation(d.bostaSubAreaId) : null;
    if (!loc) return { ok: false, error: "invalid", details: ["bostaSubAreaId"] };
    Object.assign(d, { zoneId: loc.zoneId, city: loc.areaName.slice(0, 120), area: loc.name.slice(0, 120) });
    bosta = { bostaAreaId: loc.areaId, bostaSubAreaId: loc.id };
  }

  try {
    const { order, token } = await createOrder({
      ...d,
      ...bosta,
      customerId: customer?.id ?? null,
      source: "website",
      maxPendingPerPhone: MAX_PENDING_PER_PHONE,
    });
    if (customer && d.saveAddress) {
      const A = schema.customerAddresses;
      const exists = await db.query.customerAddresses.findFirst({
        where: and(eq(A.customerId, customer.id), eq(A.address, d.address), eq(A.city, d.city), eq(A.area, d.area)),
      });
      if (!exists) {
        await db.insert(A).values({ customerId: customer.id, shippingZoneId: d.zoneId, city: d.city, area: d.area, address: d.address });
      }
    }
    return { ok: true, url: `/${d.locale}/orders/${order.orderNumber}?t=${token}&new=1` };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, error: e.code, details: e.details };
    console.error("placeOrder", e);
    return { ok: false, error: "invalid" };
  }
}

/* ───────────── Back in stock ───────────── */

const BackInStockSchema = z.object({ variantId: z.number().int().positive(), contact: z.string().trim().min(1).max(160) });

export async function requestBackInStock(variantId: number, contact: string): Promise<{ ok: boolean }> {
  if (await limited("bis", 10, 60_000)) return { ok: false };
  const parsed = BackInStockSchema.safeParse({ variantId, contact });
  if (!parsed.success) return { ok: false };
  const c = parsed.data.contact;
  const phone = normalizePhone(c);
  const email = !phone && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? c : null;
  if (!phone && !email) return { ok: false };
  const customer = await getCurrentCustomer();
  const variant = await db.query.productVariants.findFirst({ where: eq(schema.productVariants.id, parsed.data.variantId), columns: { id: true } });
  if (!variant) return { ok: false };
  await db.insert(schema.backInStockRequests).values({ variantId: variant.id, phone, email, customerId: customer?.id ?? null });
  return { ok: true };
}

/* ───────────── Customer accounts ───────────── */

const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(160),
  phone: z.string().trim(),
  email: z.string().trim().max(160),
  password: z.string().min(6).max(200),
  locale: z.enum(["ar", "en"]),
  next: z.string().optional(),
});

function safeNext(next: string | undefined, locale: string) {
  return next && /^\/(ar|en)\/[\w\-/]*$/.test(next) ? next : `/${locale}/account`;
}

export async function registerCustomer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (await limited("register", 10, 10 * 60_000)) return { ok: false, message: "Too many attempts" };
  const parsed = RegisterSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] = "invalid";
    return { ok: false, errors };
  }
  const d = parsed.data;
  const phone = normalizePhone(d.phone);
  if (!phone) return { ok: false, errors: { phone: "invalid" } };
  const email = d.email ? d.email.toLowerCase() : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, errors: { email: "invalid" } };

  // Phone or email already used: one generic answer that doesn't say which (or whether) one exists.
  const existing = await db.query.customers.findFirst({ where: eq(schema.customers.phone, phone) });
  if (existing?.passwordHash) return { ok: false, message: "exists" };
  if (email) {
    const byEmail = await db.query.customers.findFirst({ where: eq(schema.customers.email, email) });
    if (byEmail && byEmail.id !== existing?.id) return { ok: false, message: "exists" };
  }
  const passwordHash = await hashPassword(d.password);
  let id: number;
  if (existing) {
    // A guest who ordered before: the phone is the same customer record (admin history),
    // but the new account sees none of the guest orders: nobody proves they own the phone.
    // Older guest orders left notifications on this record; drop them so they don't show.
    await db.update(schema.customers).set({ name: d.name, email, passwordHash }).where(eq(schema.customers.id, existing.id));
    await db.delete(schema.customerNotifications).where(eq(schema.customerNotifications.customerId, existing.id));
    id = existing.id;
  } else {
    const [c] = await db.insert(schema.customers).values({ name: d.name, phone, email, passwordHash }).returning({ id: schema.customers.id });
    id = c.id;
  }
  await createCustomerSession(id);
  redirect(safeNext(d.next, d.locale));
}

export async function loginCustomer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (await limited("login", 10, 60_000)) return { ok: false, message: "rate" };
  const login = String(fd.get("login") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  // Per-account limit (10 / 15 min, any IP) + same timing with or without an account: src/lib/login-guard.ts.
  const r = await checkCustomerLogin(normalizePhone(login), login, password, await clientIp());
  if (!r.ok) return { ok: false, message: r.error };
  await db.update(schema.customers).set({ lastLoginAt: new Date() }).where(eq(schema.customers.id, r.customerId));
  await createCustomerSession(r.customerId);
  redirect(safeNext(String(fd.get("next") ?? ""), locale));
}

export async function logoutCustomer(fd: FormData) {
  await destroyCustomerSession();
  redirect(`/${fd.get("locale") === "en" ? "en" : "ar"}`);
}

async function requireCustomer(locale: string) {
  const c = await getCurrentCustomer();
  if (!c) redirect(`/${locale}/account/login`);
  return c;
}

const SavedAddressSchema = z.object({
  label: z.string().trim().max(60).optional(),
  zoneId: z.coerce.number().int().positive(),
  ...addressFields,
});

export async function saveAddress(fd: FormData) {
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const c = await requireCustomer(locale);
  const d = SavedAddressSchema.safeParse(Object.fromEntries(fd));
  if (!d.success) {
    const bad = [...new Set(d.error.issues.map((i) => String(i.path[0])))].join(",");
    redirect(`/${locale}/account/addresses?error=${encodeURIComponent(bad)}`);
  }
  await db.insert(schema.customerAddresses).values({
    customerId: c.id,
    label: d.data.label || null,
    shippingZoneId: d.data.zoneId,
    city: d.data.city,
    area: d.data.area,
    address: d.data.address,
  });
  redirect(`/${locale}/account/addresses`);
}

export async function deleteAddress(fd: FormData) {
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const c = await requireCustomer(locale);
  await db
    .delete(schema.customerAddresses)
    .where(and(eq(schema.customerAddresses.id, Number(fd.get("id"))), eq(schema.customerAddresses.customerId, c.id)));
  redirect(`/${locale}/account/addresses`);
}

export async function markNotificationsRead(fd: FormData) {
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const c = await requireCustomer(locale);
  await db
    .update(schema.customerNotifications)
    .set({ readAt: new Date() })
    .where(and(eq(schema.customerNotifications.customerId, c.id), sql`${schema.customerNotifications.readAt} is null`));
  redirect(`/${locale}/account/notifications`);
}

/** Customer asks to exchange a delivered order (within the allowed days). */
export async function requestExchange(fd: FormData) {
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const number = Number(fd.get("orderNumber"));
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000);
  const token = String(fd.get("t") ?? "");
  const customer = await getCurrentCustomer();
  const order = await db.query.orders.findFirst({ where: eq(schema.orders.orderNumber, number) });
  const allowed = order && ((customer && order.accountCustomerId === customer.id) || token === orderToken(order.id));
  if (!order || !allowed) redirect(`/${locale}`);
  const s = await getSettings();
  const deadline = order.deliveredAt ? order.deliveredAt.getTime() + s.exchangeDays * 86400_000 : 0;
  const back = customer ? `/${locale}/account/orders/${number}` : `/${locale}/orders/${number}?t=${token}`;
  if (order.status !== "delivered" || Date.now() > deadline || order.exchangeRequestedAt || note.length < 3) {
    redirect(`${back}${back.includes("?") ? "&" : "?"}exchange=denied`);
  }
  await db.update(schema.orders).set({ exchangeRequestedAt: new Date(), exchangeRequestNote: note }).where(eq(schema.orders.id, order.id));
  redirect(`${back}${back.includes("?") ? "&" : "?"}exchange=sent`);
}

