import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lt, notInArray, notLike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { normalizePhone, toNumber } from "@/lib/utils";
import { BostaError, bostaEnabled, createOrder, getOrderStatus, type CreateOrderInput } from "./client";
import { applyBostaStatus, recordBostaStatus } from "./statuses";
import { discordNotifyBostaChange } from "@/lib/discord/orders";

type Order = typeof schema.orders.$inferSelect;

/* ───────────────────────── Easy-to-change rules ───────────────────────── */

/** Cash Bosta collects from the customer: the order total (items − discounts + delivery). */
export function bostaCodAmount(order: Pick<Order, "total">): number {
  return toNumber(order.total);
}

/** Only orders in this status can be sent. */
export const BOSTA_SENDABLE_STATUS = "confirmed" as const;

/**
 * A send that started this long ago and never saved an answer was cut off
 * (server stopped mid-send; each Bosta call times out after 12 s). After it,
 * the admin may retry, after checking Bosta's panel.
 */
export const BOSTA_STUCK_MS = 2 * 60_000;

/** "Sending…" for longer than BOSTA_STUCK_MS, and not a known "sent but not saved". */
export function bostaSendStuck(o: Pick<Order, "bostaOrderId" | "bostaSentAt" | "bostaError">, now = Date.now()): boolean {
  return !o.bostaOrderId && !!o.bostaSentAt && !o.bostaError?.startsWith(BOSTA_ERR_UNSAVED) && now - o.bostaSentAt.getTime() > BOSTA_STUCK_MS;
}

/** Our statuses that need no more status refreshes. */
const FINAL_STATUSES = ["delivered", "cancelled", "returned"] as const;

/**
 * Bosta's only note field (product_note): the order's notes, never the items list.
 * «الزبون: … | الإدارة: …»; only the one that exists; "" when there is none.
 */
export function bostaNotes(o: Pick<Order, "customerNote" | "internalNote">): string {
  const customer = o.customerNote?.trim();
  const admin = o.internalNote?.trim();
  return [customer && `الزبون: ${customer}`, admin && `الإدارة: ${admin}`].filter(Boolean).join(" | ").slice(0, 2000);
}

/** Local format 05XXXXXXXX: no spaces/dashes, +970/+972 → 0. */
export function bostaPhone(phone: string): string {
  return normalizePhone(phone) ?? phone.replace(/[^\d]/g, "");
}

/** The id Bosta's status/edit endpoints get: the sequence when we have one, else the internal ID. */
export function bostaRef(o: Pick<Order, "bostaOrderId" | "bostaSequence">): string | null {
  return o.bostaSequence || o.bostaOrderId || null;
}

/* ───────────────────────── City / neighbourhood → Bosta ───────────────────────── */

export const locationKey = (v: string | null | undefined) => (v ?? "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 120);

/** Linked Bosta area / sub-area for an order's city + neighbourhood (exact pair first, then the city default). */
export async function resolveBostaLocation(city: string | null, area: string | null): Promise<{ areaId: number | null; subAreaId: number | null }> {
  const cityKey = locationKey(city);
  if (!cityKey) return { areaId: null, subAreaId: null };
  const areaKey = locationKey(area);
  const m = schema.bostaLocationMap;
  const rows = await db
    .select({ areaKey: m.areaKey, areaId: m.bostaAreaId, subAreaId: m.bostaSubAreaId })
    .from(m)
    .where(and(eq(m.cityKey, cityKey), inArray(m.areaKey, areaKey ? [areaKey, ""] : [""])));
  const exact = areaKey ? rows.find((r) => r.areaKey === areaKey) : undefined;
  const def = rows.find((r) => r.areaKey === "");
  if (exact?.areaId) return { areaId: exact.areaId, subAreaId: exact.subAreaId ?? (def?.areaId === exact.areaId ? (def.subAreaId ?? null) : null) };
  return { areaId: def?.areaId ?? null, subAreaId: def?.subAreaId ?? null };
}

/** Save (or clear, when areaId is null) the link for a city + neighbourhood ("" = city default). */
export async function saveBostaLocation(city: string, area: string, areaId: number | null, subAreaId: number | null) {
  const cityKey = locationKey(city);
  if (!cityKey) return;
  const areaKey = locationKey(area);
  await db
    .insert(schema.bostaLocationMap)
    .values({ city: city.trim().slice(0, 120), area: area.trim().slice(0, 120), cityKey, areaKey, bostaAreaId: areaId, bostaSubAreaId: areaId ? subAreaId : null })
    .onConflictDoUpdate({
      target: [schema.bostaLocationMap.cityKey, schema.bostaLocationMap.areaKey],
      set: { bostaAreaId: areaId, bostaSubAreaId: areaId ? subAreaId : null, updatedAt: new Date() },
    });
}

/** Checks that the sub-area exists, is active and belongs to the area. */
export async function validBostaPair(areaId: number, subAreaId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.bostaSubAreas.id })
    .from(schema.bostaSubAreas)
    .innerJoin(schema.bostaAreas, eq(schema.bostaAreas.bostaId, schema.bostaSubAreas.areaBostaId))
    .where(
      and(
        eq(schema.bostaSubAreas.bostaId, subAreaId),
        eq(schema.bostaSubAreas.areaBostaId, areaId),
        eq(schema.bostaSubAreas.active, true),
        eq(schema.bostaAreas.active, true),
      ),
    )
    .limit(1);
  return !!row;
}

/* ───────────────────────── Send / status ───────────────────────── */

export type BostaResult = { ok: true; message?: string; unsaved?: boolean } | { ok: false; code: "not_found" | "status" | "sent" | "location" | "no_ref" | "bosta"; message?: string; noAnswer?: boolean };

/** Merge one entry into orders.bosta_payload (keeps the other keys). */
const payloadPatch = (key: "send" | "status", value: unknown) =>
  sql`coalesce(${schema.orders.bostaPayload}, '{}'::jsonb) || jsonb_build_object(${key}::text, ${JSON.stringify(value)}::jsonb)`;

export async function sendOrderToBosta(orderId: number, location: { areaId: number; subAreaId: number }): Promise<BostaResult> {
  const order = await db.query.orders.findFirst({ where: eq(schema.orders.id, orderId), with: { items: { orderBy: (i, { asc }) => [asc(i.id)] } } });
  if (!order) return { ok: false, code: "not_found" };
  if (order.status !== BOSTA_SENDABLE_STATUS) return { ok: false, code: "status" };
  if (order.bostaOrderId || (order.bostaSentAt && !bostaSendStuck(order))) return { ok: false, code: "sent" };
  if (!(await validBostaPair(location.areaId, location.subAreaId))) return { ok: false, code: "location" };

  // Claim the order first, so a double click / second admin can't create two Bosta orders.
  // A stuck claim (cut-off send, see bostaSendStuck) can be taken over by a retry.
  const o = schema.orders;
  const claimed = await db
    .update(o)
    .set({ bostaSentAt: new Date() })
    .where(
      and(
        eq(o.id, orderId),
        eq(o.status, BOSTA_SENDABLE_STATUS),
        isNull(o.bostaOrderId),
        or(
          isNull(o.bostaSentAt),
          and(lt(o.bostaSentAt, new Date(Date.now() - BOSTA_STUCK_MS)), or(isNull(o.bostaError), notLike(o.bostaError, `${BOSTA_ERR_UNSAVED}%`))),
        ),
      ),
    )
    .returning({ id: schema.orders.id });
  if (!claimed.length) return { ok: false, code: "sent" };

  const input: CreateOrderInput = {
    customer_name: order.customerName,
    customer_mobile: bostaPhone(order.phone),
    customer_address: [order.city, order.area, order.address].map((v) => v?.trim()).filter(Boolean).join(" - "),
    customer_area: location.areaId,
    customer_sub_area: location.subAreaId,
    reference_id: String(order.orderNumber),
    cost: bostaCodAmount(order),
    no_of_items: order.items.reduce((n, i) => n + i.quantity, 0),
    product_note: bostaNotes(order),
  };

  let res: Awaited<ReturnType<typeof createOrder>>;
  try {
    res = await createOrder(input);
  } catch (e) {
    const err = e instanceof BostaError ? e : new BostaError((e as Error).message);
    // Release the claim so it can be retried (after checking Bosta's panel when there was no answer).
    await db
      .update(schema.orders)
      .set({
        bostaSentAt: null,
        bostaError: (err.noAnswer ? `no_answer: ${err.message}` : err.message).slice(0, 1000),
        bostaErrorAt: new Date(),
        bostaPayload: payloadPatch("send", { at: new Date().toISOString(), request: input, error: err.message, response: err.raw }),
      })
      .where(eq(schema.orders.id, orderId));
    console.error(`[bosta] order #${order.orderNumber} send failed:`, err.message);
    return { ok: false, code: "bosta", message: err.message, noAnswer: err.noAnswer };
  }

  // Bosta created the order. From here on the claim is never released (no "Retry"),
  // or a second click would create a duplicate at Bosta. Saving the answer is retried.
  const saved = await saveBostaAnswer(orderId, input, res);
  if (saved) {
    console.info(`[bosta] order #${order.orderNumber} sent: ID=${res.id} sequence=${res.sequence ?? "-"}`);
    return { ok: true, message: res.id };
  }
  console.error(`[bosta] order #${order.orderNumber} sent (ID=${res.id}) but saving the answer failed`);
  await db
    .update(schema.orders)
    .set({ bostaError: `${BOSTA_ERR_UNSAVED}${res.id}`.slice(0, 1000), bostaErrorAt: new Date() })
    .where(and(eq(schema.orders.id, orderId), isNull(schema.orders.bostaOrderId)))
    .catch((e) => console.error(`[bosta] order #${order.orderNumber} marking "sent, not saved" failed:`, e));
  return { ok: true, message: res.id, unsaved: true };
}

/**
 * Save Bosta's answer on the order: the full update (with the payload), then the
 * essentials only, a few times. True when the Bosta ID is stored.
 */
async function saveBostaAnswer(orderId: number, input: CreateOrderInput, res: Awaited<ReturnType<typeof createOrder>>): Promise<boolean> {
  const essentials = {
    bostaOrderId: res.id.slice(0, 60),
    bostaSequence: res.sequence?.slice(0, 60) ?? null,
    bostaStatus: "created",
    bostaStatusAt: new Date(),
    bostaError: null,
    bostaErrorAt: null,
  };
  for (const [i, withPayload] of [true, false, false].entries()) {
    try {
      await db
        .update(schema.orders)
        .set(withPayload ? { ...essentials, bostaPayload: payloadPatch("send", { at: new Date().toISOString(), request: input, response: res.raw }) } : essentials)
        .where(eq(schema.orders.id, orderId));
      return true;
    } catch (e) {
      console.error(`[bosta] saving the answer for order ${orderId} failed (try ${i + 1}):`, (e as Error).message);
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  return false;
}

export async function refreshBostaStatus(orderId: number): Promise<BostaResult> {
  const order = await db.query.orders.findFirst({
    where: eq(schema.orders.id, orderId),
    columns: { id: true, orderNumber: true, bostaOrderId: true, bostaSequence: true, bostaStatus: true },
  });
  if (!order) return { ok: false, code: "not_found" };
  const ref = bostaRef(order);
  if (!ref) return { ok: false, code: "no_ref" };
  try {
    const res = await getOrderStatus(ref);
    console.info(`[bosta] order #${order.orderNumber} status via order_id=${ref} (${order.bostaSequence ? "sequence" : "ID"}): ${res.status}`);
    await db
      .update(schema.orders)
      .set({
        bostaStatus: res.status.slice(0, 120),
        bostaStatusAt: new Date(),
        bostaPayload: payloadPatch("status", { at: new Date().toISOString(), orderId: ref, response: res.raw }),
      })
      .where(eq(schema.orders.id, orderId));
    // Auto order status (mapping in admin → Bosta). Never fails the refresh.
    let moved: Awaited<ReturnType<typeof applyBostaStatus>> = [];
    try {
      await recordBostaStatus(res.status);
      moved = await applyBostaStatus(orderId, res.status);
    } catch (e) {
      console.error(`[bosta] order #${order.orderNumber} status mapping failed:`, (e as Error).message);
    }
    // Discord (optional): delivered / returned / failed delivery. Never fails the refresh.
    await discordNotifyBostaChange(orderId, order.bostaStatus, res.status, moved);
    return { ok: true, message: res.status };
  } catch (e) {
    const msg = (e as Error).message;
    console.error(`[bosta] order #${order.orderNumber} status via order_id=${ref} failed:`, msg);
    await db
      .update(schema.orders)
      .set({ bostaPayload: payloadPatch("status", { at: new Date().toISOString(), orderId: ref, error: msg, response: e instanceof BostaError ? e.raw : null }) })
      .where(eq(schema.orders.id, orderId));
    return { ok: false, code: "bosta", message: msg };
  }
}

/** Refresh sent orders that aren't final on our side, oldest check first (capped per click). */
export async function refreshAllBostaStatuses(limit = 30): Promise<{ total: number; ok: number; failed: number }> {
  const o = schema.orders;
  const rows = await db
    .select({ id: o.id })
    .from(o)
    .where(and(isNotNull(o.bostaOrderId), notInArray(o.status, [...FINAL_STATUSES])))
    .orderBy(sql`${o.bostaStatusAt} asc nulls first`, asc(o.id))
    .limit(limit);
  let ok = 0;
  let failed = 0;
  const queue = rows.map((r) => r.id);
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      const r = await refreshBostaStatus(id);
      if (r.ok) ok++;
      else failed++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
  return { total: rows.length, ok, failed };
}

/* ───────────────────────── Automatic send (order confirmed) ───────────────────────── */

/** Error codes saved in orders.bosta_error besides Bosta's own messages. */
export const BOSTA_ERR_LOCATION = "location";
/** Bosta created the order (ID after the prefix) but saving its answer here failed: never resend. */
export const BOSTA_ERR_UNSAVED = "unsaved:";

/** Where to send an order: its checkout ids, else the linking screen (older / manual orders). */
export async function bostaLocationForOrder(o: Pick<Order, "bostaAreaId" | "bostaSubAreaId" | "city" | "area">) {
  if (o.bostaAreaId && o.bostaSubAreaId) return { areaId: o.bostaAreaId, subAreaId: o.bostaSubAreaId };
  return resolveBostaLocation(o.city, o.area);
}

/**
 * Called after an admin moves an order to "confirmed". Sends it to Bosta with
 * the usual rules (double-send protection included). Never throws: a failure
 * is saved on the order (bosta_error) for the "Retry" button and the list flag.
 */
export async function autoSendToBosta(orderId: number): Promise<void> {
  if (!bostaEnabled()) return;
  try {
    const order = await db.query.orders.findFirst({ where: eq(schema.orders.id, orderId) });
    if (!order || order.status !== BOSTA_SENDABLE_STATUS || order.bostaOrderId || order.bostaSentAt) return;
    const loc = await bostaLocationForOrder(order);
    const r =
      loc.areaId && loc.subAreaId
        ? await sendOrderToBosta(orderId, { areaId: loc.areaId, subAreaId: loc.subAreaId })
        : ({ ok: false, code: "location" } as const);
    // Bosta failures are already saved by sendOrderToBosta; save ours (no / invalid location).
    if (!r.ok && r.code === "location") {
      await db.update(schema.orders).set({ bostaError: BOSTA_ERR_LOCATION, bostaErrorAt: new Date() }).where(eq(schema.orders.id, orderId));
    }
    console.info(`[bosta] order #${order.orderNumber} auto-send: ${r.ok ? "sent" : `failed (${r.code})`}`);
  } catch (e) {
    console.error(`[bosta] auto-send for order ${orderId} failed:`, e);
    await db
      .update(schema.orders)
      .set({ bostaError: String((e as Error).message ?? e).slice(0, 1000), bostaErrorAt: new Date() })
      .where(and(eq(schema.orders.id, orderId), isNull(schema.orders.bostaOrderId)))
      .catch(() => {});
  }
}
