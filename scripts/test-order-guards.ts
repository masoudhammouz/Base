/**
 * DB test for the checkout guards (security fix, item 11):
 *   - a blocked customer (by phone, or by signed-in account) is refused
 *   - a phone with 3 "pending" orders can't place a 4th (any source counts)
 *   - 4 orders sent at the same time for one phone: only up to the limit get in
 *
 * Writes to the database: creates its own zone / product / variant / customers /
 * orders (all named "SECTEST-<run>") and deletes all of them at the end, even
 * when a check fails. NEVER run it against a production database.
 *
 * Refuses to run unless TEST_DB_HOST is exactly the host in DATABASE_URL:
 *   TEST_DB_HOST=<host of the dev DB> npx tsx --conditions=react-server scripts/test-order-guards.ts
 */
import "./env";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";

const host = new URL(process.env.DATABASE_URL ?? "postgres://none").hostname;
if (!process.env.TEST_DB_HOST || process.env.TEST_DB_HOST !== host) {
  console.error(`Refused: set TEST_DB_HOST to the database host (${host}) to confirm it is a dev/test database.`);
  process.exit(1);
}

// What Next's server sets up before running app code (needed by next/cache outside a request).
(globalThis as unknown as { AsyncLocalStorage: unknown }).AsyncLocalStorage = AsyncLocalStorage;
// Outside a Next request unstable_cache needs a cache: a no-op one, so every read goes to the DB.
(globalThis as unknown as { __incrementalCache: unknown }).__incrementalCache = {
  isOnDemandRevalidate: false,
  generateSimpleCacheKey: async (k: string) => k,
  get: async () => null,
  set: async () => {},
};

async function main() {
  // Imported after the check: importing @/db opens the connection pool.
  const { db, schema } = await import("../src/db");
  const { createOrder, isBlockedBuyer, OrderError } = await import("../src/lib/orders");
  const { MAX_PENDING_PER_PHONE } = await import("../src/lib/order-limits");
  const { eq, inArray, like } = await import("drizzle-orm");

  const run = `SECTEST-${Date.now()}`;
  // Fake numbers in the 0590000xxx range (normalizePhone needs 05 + 8 digits).
  const rnd = () => `0590${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  const phoneA = rnd(); // pending limit
  const phoneB = rnd(); // blocked by phone
  const phoneC = rnd(); // concurrent orders
  const results: string[] = [];
  const created = { zoneId: 0, productId: 0, customerIds: [] as number[], orderIds: [] as number[] };

  try {
    const [zone] = await db.insert(schema.shippingZones).values({ nameAr: run, nameEn: run, price: "0" }).returning();
    created.zoneId = zone.id;
    const [product] = await db.insert(schema.products).values({ slug: run.toLowerCase(), nameAr: run, nameEn: run, price: "10", status: "active" }).returning();
    created.productId = product.id;
    const [variant] = await db.insert(schema.productVariants).values({ productId: product.id, sku: run, stockQuantity: 100 }).returning();

    const order = (phone: string, source: "website" | "whatsapp" = "website", limit = true) =>
      createOrder({
        lines: [{ variantId: variant.id, qty: 1 }],
        name: run,
        phone,
        zoneId: zone.id,
        city: "Test",
        area: "Test",
        address: "Security test, delete me",
        locale: "ar",
        source,
        maxPendingPerPhone: limit ? MAX_PENDING_PER_PHONE : undefined,
      }).then((r) => {
        created.orderIds.push(r.order.id);
        return r;
      });

    // 1) Pending limit: 2 website + 1 manual (whatsapp, no limit) = 3 pending → the 4th website order is refused.
    await order(phoneA);
    await order(phoneA);
    await order(phoneA, "whatsapp", false);
    await assert.rejects(order(phoneA), (e) => e instanceof OrderError && e.code === "pending");
    results.push("✔ 4th order for a phone with 3 pending orders (any source) is refused");

    // 2) Once one is no longer pending, the phone can order again.
    await db.update(schema.orders).set({ status: "confirmed" }).where(eq(schema.orders.id, created.orderIds[0]));
    await order(phoneA);
    results.push("✔ after one order is confirmed, a new order is allowed again");

    // 3) Race: 4 orders at the same time for a new phone → exactly 3 get in.
    const race = await Promise.allSettled([1, 2, 3, 4].map(() => order(phoneC)));
    const okCount = race.filter((r) => r.status === "fulfilled").length;
    assert.equal(okCount, MAX_PENDING_PER_PHONE);
    results.push(`✔ 4 simultaneous orders for one phone → ${okCount} accepted, rest refused`);

    // 4) Blocked customer, by phone (guest checkout).
    const [blocked] = await db.insert(schema.customers).values({ name: run, phone: phoneB, isBlocked: true }).returning();
    created.customerIds.push(blocked.id);
    assert.equal(await isBlockedBuyer(phoneB, null), true);
    results.push("✔ blocked customer is refused by phone (guest)");

    // 5) Blocked, by signed-in account, even with another phone typed in.
    assert.equal(await isBlockedBuyer(rnd(), blocked.id), true);
    results.push("✔ blocked customer is refused by account even with a different phone");

    // 6) Not blocked → allowed (customer A exists from step 1, not blocked).
    assert.equal(await isBlockedBuyer(phoneA, null), false);
    assert.equal(await isBlockedBuyer(null, null), false);
    results.push("✔ normal customer is not refused");

    // 7) Unblocking lets them order again.
    await db.update(schema.customers).set({ isBlocked: false }).where(eq(schema.customers.id, blocked.id));
    assert.equal(await isBlockedBuyer(phoneB, null), false);
    results.push("✔ after unblocking, the customer is allowed");
  } finally {
    // Cleanup: everything this run created (also customers createOrder made by phone).
    const phones = [phoneA, phoneB, phoneC];
    const orders = await db.select({ id: schema.orders.id }).from(schema.orders).where(inArray(schema.orders.phone, phones));
    const orderIds = [...new Set([...created.orderIds, ...orders.map((o) => o.id)])];
    if (orderIds.length) {
      await db.delete(schema.stockMovements).where(inArray(schema.stockMovements.orderId, orderIds));
      await db.delete(schema.orders).where(inArray(schema.orders.id, orderIds)); // items, history, notifications cascade
    }
    if (created.productId) await db.delete(schema.products).where(eq(schema.products.id, created.productId)); // variant + its movements cascade
    await db.delete(schema.customers).where(inArray(schema.customers.phone, phones));
    if (created.zoneId) await db.delete(schema.shippingZones).where(eq(schema.shippingZones.id, created.zoneId));

    // Verify nothing is left.
    const left = {
      orders: (await db.select({ id: schema.orders.id }).from(schema.orders).where(inArray(schema.orders.phone, phones))).length,
      customers: (await db.select({ id: schema.customers.id }).from(schema.customers).where(inArray(schema.customers.phone, phones))).length,
      products: (await db.select({ id: schema.products.id }).from(schema.products).where(like(schema.products.nameEn, "SECTEST-%"))).length,
      zones: (await db.select({ id: schema.shippingZones.id }).from(schema.shippingZones).where(like(schema.shippingZones.nameEn, "SECTEST-%"))).length,
    };
    console.log(results.join("\n"));
    console.log(`cleanup → left behind: ${JSON.stringify(left)}`);
    await (globalThis as unknown as { pgPool?: { end(): Promise<void> } }).pgPool?.end();
  }
}

main().catch((e) => {
  console.error("✖ FAILED:", e);
  process.exit(1);
});
