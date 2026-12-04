/**
 * DB test for coupon limits (security fix 6):
 *   maxUsesPerPhone: one phone can't use a coupon more than N times (cancelled orders don't count),
 *   also when orders are sent at the same time; the global maxUses stays atomic.
 *
 * Creates its own zone / product / coupons / orders (SECTEST-…) and deletes them at the end.
 *   TEST_DB_HOST=<dev DB host> npx tsx --conditions=react-server scripts/test-coupon-guards.ts
 */
import { runChecks } from "./dev-db-test";
import assert from "node:assert/strict";

async function main() {
  const { db, schema } = await import("../src/db");
  const { createOrder, OrderError } = await import("../src/lib/orders");
  const { eq, inArray, like } = await import("drizzle-orm");

  const run = `SECTEST${Date.now()}`;
  const rnd = () => `0590${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  const [pX, pY, pZ, pW] = [rnd(), rnd(), rnd(), rnd()];
  const phones = [pX, pY, pZ, pW];
  const ids = { zone: 0, product: 0 };

  await runChecks(
    "coupon limits (fix 6)",
    async (pass) => {
      const [zone] = await db.insert(schema.shippingZones).values({ nameAr: run, nameEn: run, price: "0" }).returning();
      ids.zone = zone.id;
      const [product] = await db.insert(schema.products).values({ slug: run.toLowerCase(), nameAr: run, nameEn: run, price: "100", status: "active" }).returning();
      ids.product = product.id;
      const [variant] = await db.insert(schema.productVariants).values({ productId: product.id, sku: run, stockQuantity: 100 }).returning();
      await db.insert(schema.coupons).values([
        { code: `${run}A`, type: "percent", value: "10", maxUsesPerPhone: 2 },
        { code: `${run}B`, type: "percent", value: "10", maxUsesPerPhone: 1 },
        { code: `${run}C`, type: "percent", value: "10" },
        { code: `${run}D`, type: "percent", value: "10", maxUses: 2 },
      ]);

      const order = (phone: string, couponCode: string) =>
        createOrder({ lines: [{ variantId: variant.id, qty: 1 }], name: run, phone, zoneId: zone.id, city: "T", area: "T", address: "Security test, delete me", locale: "ar", couponCode });
      const refused = (p: Promise<unknown>) => assert.rejects(p, (e) => e instanceof OrderError && e.code === "coupon");

      // 1) Limit 2 per phone: 3rd use on the same phone is refused; another phone is fine.
      const first = await order(pX, `${run}A`);
      assert.equal(first.order.couponCode, `${run}A`);
      await order(pX, `${run}A`);
      await refused(order(pX, `${run}A`));
      await order(pY, `${run}A`);
      pass("maxUsesPerPhone=2: 3rd order with the coupon on the same phone refused; another phone can use it");

      // 2) A cancelled order gives the use back.
      await db.update(schema.orders).set({ status: "cancelled" }).where(eq(schema.orders.id, first.order.id));
      await order(pX, `${run}A`);
      pass("a cancelled order doesn't count: the phone can use the coupon again");

      // 3) Race: limit 1, 3 orders at the same time on one phone → exactly 1.
      const race = await Promise.allSettled([1, 2, 3].map(() => order(pZ, `${run}B`)));
      assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
      pass("maxUsesPerPhone=1: 3 simultaneous orders on one phone → exactly 1 gets the coupon");

      // 4) No per-phone limit (null) → unlimited.
      for (let i = 0; i < 4; i++) await order(pW, `${run}C`);
      pass("maxUsesPerPhone empty (null) → no per-phone limit");

      // 5) Global maxUses still atomic.
      await order(pX, `${run}D`);
      await order(pY, `${run}D`);
      await refused(order(pZ, `${run}D`));
      pass("global maxUses=2 still enforced (3rd use by any phone refused)");
    },
    async () => {
      const orders = await db.select({ id: schema.orders.id }).from(schema.orders).where(inArray(schema.orders.phone, phones));
      if (orders.length) {
        const oid = orders.map((o) => o.id);
        await db.delete(schema.stockMovements).where(inArray(schema.stockMovements.orderId, oid));
        await db.delete(schema.orders).where(inArray(schema.orders.id, oid));
      }
      if (ids.product) await db.delete(schema.products).where(eq(schema.products.id, ids.product));
      await db.delete(schema.coupons).where(like(schema.coupons.code, `${run}%`));
      await db.delete(schema.customers).where(inArray(schema.customers.phone, phones));
      if (ids.zone) await db.delete(schema.shippingZones).where(eq(schema.shippingZones.id, ids.zone));
      return {
        orders: (await db.select().from(schema.orders).where(inArray(schema.orders.phone, phones))).length,
        coupons: (await db.select().from(schema.coupons).where(like(schema.coupons.code, "SECTEST%"))).length,
        products: (await db.select().from(schema.products).where(like(schema.products.nameEn, "SECTEST%"))).length,
        customers: (await db.select().from(schema.customers).where(inArray(schema.customers.phone, phones))).length,
        zones: (await db.select().from(schema.shippingZones).where(like(schema.shippingZones.nameEn, "SECTEST%"))).length,
      };
    },
  );
}

void main();
