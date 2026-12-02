import "server-only";
import { and, eq, isNotNull, notInArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { changeOrderStatus, TRANSITIONS, type OrderStatus } from "@/lib/orders";

/**
 * Bosta status → our order status (admin → Bosta → "Bosta statuses").
 * Every status Bosta reports is recorded; a new one is "unmapped" and changes
 * nothing. A mapped one moves the order FORWARD only, through the normal
 * changeOrderStatus() (stock, history, customer notification), one allowed
 * step at a time, each logged in the history as an automatic Bosta update.
 */

/** Forward order of our statuses; a Bosta update never moves an order back. */
const RANK: Record<OrderStatus, number> = { pending: 0, confirmed: 1, processing: 2, shipped: 3, delivered: 4, returned: 5, cancelled: 5 };
const FINAL: OrderStatus[] = ["delivered", "cancelled", "returned"];

export const bostaStatusKey = (s: string) => s.trim().slice(0, 120);

/** Save a status Bosta reported (new ones start unmapped). */
export async function recordBostaStatus(status: string) {
  const key = bostaStatusKey(status);
  if (!key) return;
  await db
    .insert(schema.bostaStatusMap)
    .values({ bostaStatus: key, seenCount: 1 })
    .onConflictDoUpdate({
      target: schema.bostaStatusMap.bostaStatus,
      set: { seenCount: sql`${schema.bostaStatusMap.seenCount} + 1`, lastSeenAt: new Date() },
    });
}

/** Shortest chain of allowed transitions from → to, every step moving forward. */
function forwardPath(from: OrderStatus, to: OrderStatus): OrderStatus[] | null {
  if (RANK[to] <= RANK[from]) return null;
  const prev = new Map<OrderStatus, OrderStatus>();
  const queue: OrderStatus[] = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === to) {
      const path: OrderStatus[] = [];
      for (let s: OrderStatus | undefined = to; s && s !== from; s = prev.get(s)) path.unshift(s);
      return path;
    }
    for (const next of TRANSITIONS[cur]) {
      if (RANK[next] > RANK[cur] && RANK[next] <= RANK[to] && !prev.has(next) && next !== from) {
        prev.set(next, cur);
        queue.push(next);
      }
    }
  }
  return null;
}

/** Apply the mapping for this Bosta status to one order. Returns the statuses it moved through. */
export async function applyBostaStatus(orderId: number, bostaStatus: string): Promise<OrderStatus[]> {
  const key = bostaStatusKey(bostaStatus);
  const map = await db.query.bostaStatusMap.findFirst({ where: eq(schema.bostaStatusMap.bostaStatus, key) });
  const target = map?.reviewed ? map.orderStatus : null;
  if (!target) return [];
  const order = await db.query.orders.findFirst({ where: eq(schema.orders.id, orderId), columns: { id: true, orderNumber: true, status: true } });
  if (!order || order.status === target) return [];
  const path = forwardPath(order.status, target);
  if (!path) {
    console.info(`[bosta] order #${order.orderNumber}: "${key}" → ${target} skipped (from ${order.status}: not a forward move)`);
    return [];
  }
  const done: OrderStatus[] = [];
  for (const step of path) {
    try {
      await changeOrderStatus(orderId, step, { note: `تحديث تلقائي من بوسطة / Automatic Bosta update (${key})`, userId: null });
      done.push(step);
    } catch (e) {
      console.error(`[bosta] order #${order.orderNumber}: auto status ${step} failed:`, (e as Error).message);
      break;
    }
  }
  if (done.length) console.info(`[bosta] order #${order.orderNumber}: "${key}" → ${done.join(" → ")}`);
  return done;
}

/** After the admin maps a status: apply it now to open orders currently in that Bosta status. */
export async function applyBostaStatusToAll(bostaStatus: string): Promise<number> {
  const key = bostaStatusKey(bostaStatus);
  const rows = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(and(isNotNull(schema.orders.bostaOrderId), eq(schema.orders.bostaStatus, key), notInArray(schema.orders.status, FINAL)))
    .limit(500);
  let changed = 0;
  for (const r of rows) if ((await applyBostaStatus(r.id, key)).length) changed++;
  return changed;
}
