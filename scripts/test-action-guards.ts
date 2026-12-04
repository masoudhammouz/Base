/**
 * HTTP test of public server actions against a LOCAL production server (security fix 7):
 *   requestBackInStock rejects junk input (zod) and unknown variants,
 *   searchSuggest and refreshCart are rate-limited per IP (refreshCart answers null, so the
 *   browser keeps the cart).
 *
 * Needs `npm run build && npx next start -p 3123` running on the dev DB, then:
 *   TEST_DB_HOST=<dev DB host> BASE_URL=http://localhost:3123 npx tsx --conditions=react-server scripts/test-action-guards.ts
 * Only localhost is accepted. Uses fake client IPs (203.0.113.x, documentation range);
 * creates one SECTEST product and its rate-limit rows, deletes them at the end.
 */
import { runChecks } from "./dev-db-test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) {
  console.error("Refused: BASE_URL must be a local server, e.g. http://localhost:3123");
  process.exit(1);
}

type Manifest = { node: Record<string, { exportedName?: string; workers: Record<string, unknown> }> };
const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as Manifest;

/** Action id + a static page that has it (POSTing to that page runs the action). */
function action(name: string) {
  const [id, v] = Object.entries(manifest.node).find(([, v]) => v.exportedName === name) ?? [];
  if (!id || !v) throw new Error(`action ${name} not in the build`);
  const page = Object.keys(v.workers).find((w) => /^app\/\[locale\]\/\(store\)\/[a-z/]+\/page$/.test(w));
  if (!page) throw new Error(`no static page for ${name}`);
  return { id, path: `/ar/${page.replace(/^app\/\[locale\]\/\(store\)\//, "").replace(/\/page$/, "")}` };
}

async function call(name: string, args: unknown[], ip: string): Promise<unknown> {
  const a = action(name);
  const res = await fetch(BASE + a.path, {
    method: "POST",
    headers: { "Next-Action": a.id, "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component", Origin: BASE, "x-forwarded-for": ip },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("1:"));
  if (res.status !== 200 || !line) throw new Error(`${name}: HTTP ${res.status} ${text.slice(0, 200)}`);
  return JSON.parse(line.slice(2));
}

async function main() {
  const { db, schema } = await import("../src/db");
  const { eq, like } = await import("drizzle-orm");
  const run = `SECTEST${Date.now()}`;
  const ip = (n: number) => `203.0.113.${n}`;
  const phone = `0590${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  let productId = 0;

  await runChecks(
    "public actions: validation + rate limits (fix 7)",
    async (pass) => {
      // 1) Back in stock: junk input and unknown variants are refused, nothing saved.
      for (const args of [[-1, phone], ["abc", { x: 1 }], [1.5, phone], [2147483000, phone], [1, ""]]) {
        assert.deepEqual(await call("requestBackInStock", args, ip(10)), { ok: false }, JSON.stringify(args));
      }
      const saved = await db.select().from(schema.backInStockRequests).where(eq(schema.backInStockRequests.phone, phone));
      assert.equal(saved.length, 0);
      pass("requestBackInStock: negative / text / decimal / unknown variant ids and empty contact → {ok:false}, nothing saved (was a 500 crash)");

      // 2) Search: 120 a minute per IP, then empty answers.
      const [p] = await db.insert(schema.products).values({ slug: run.toLowerCase(), nameAr: run, nameEn: run, price: "10", status: "active" }).returning();
      productId = p.id;
      for (let i = 0; i < 120; i++) {
        const hits = (await call("searchSuggest", [run], ip(20))) as { slug: string }[];
        assert.equal(hits.length, 1, `search #${i + 1}`);
      }
      assert.deepEqual(await call("searchSuggest", [run], ip(20)), []);
      assert.equal(((await call("searchSuggest", [run], ip(21))) as unknown[]).length, 1);
      pass("searchSuggest: 120 searches a minute work, the 121st from that IP gets nothing; another IP still works");

      // 3) Cart refresh: 120 a minute per IP, then null (the browser keeps the cart).
      for (let i = 0; i < 120; i++) assert.ok(Array.isArray(await call("refreshCart", [[]], ip(30))), `cart #${i + 1}`);
      assert.equal(await call("refreshCart", [[]], ip(30)), null);
      assert.ok(Array.isArray(await call("refreshCart", [[]], ip(31))));
      pass("refreshCart: 120 a minute work, the 121st from that IP answers null (cart kept); another IP still works");
    },
    async () => {
      if (productId) await db.delete(schema.products).where(eq(schema.products.id, productId));
      await db.delete(schema.rateLimits).where(like(schema.rateLimits.key, "%203.0.113.%"));
      await db.delete(schema.backInStockRequests).where(eq(schema.backInStockRequests.phone, phone));
      return {
        products: (await db.select().from(schema.products).where(like(schema.products.nameEn, "SECTEST%"))).length,
        rateLimits: (await db.select().from(schema.rateLimits).where(like(schema.rateLimits.key, "%203.0.113.%"))).length,
        backInStock: (await db.select().from(schema.backInStockRequests).where(eq(schema.backInStockRequests.phone, phone))).length,
      };
    },
  );
}

void main();
