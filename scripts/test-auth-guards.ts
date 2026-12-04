/**
 * DB test for login brute-force limits (security fix 3):
 *   admin: 5 failed tries per IP+email a minute, 10 per account per 15 min whatever the IP
 *   customer: 10 per account (phone or email) per 15 min whatever the IP
 *   unknown accounts take about as long as known ones (dummy bcrypt check)
 *
 * Creates its own users / customers (SECTEST-…) and rate-limit rows, deletes them at the end.
 *   TEST_DB_HOST=<dev DB host> npx tsx --conditions=react-server scripts/test-auth-guards.ts
 */
import { runChecks } from "./dev-db-test";
import assert from "node:assert/strict";

async function main() {
  const { db, schema } = await import("../src/db");
  const { default: bcrypt } = await import("bcryptjs");
  const { checkAdminLogin, checkCustomerLogin } = await import("../src/lib/login-guard");
  const { eq, inArray, like, or } = await import("drizzle-orm");

  const run = `sectest-${Date.now()}`;
  const emailA = `${run}-a@example.test`; // per-account limit across IPs
  const emailB = `${run}-b@example.test`; // per-IP limit
  const custEmail = `${run}-c@example.test`;
  const phone = `0590${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  const GOOD = "Correct-Horse-9";
  const ip = (n: number) => `203.0.113.${n}`; // documentation range, never a real client

  await runChecks(
    "login limits (fix 3)",
    async (pass) => {
      const hash = await bcrypt.hash(GOOD, 12);
      await db.insert(schema.users).values([
        { name: run, email: emailA, passwordHash: hash, role: "staff" },
        { name: run, email: emailB, passwordHash: hash, role: "staff" },
      ]);
      await db.insert(schema.customers).values({ name: run, phone, email: custEmail, passwordHash: hash });

      // 1) Admin, per account: 10 wrong passwords from 10 different IPs → even the right one is refused, from a new IP.
      for (let i = 1; i <= 10; i++) assert.deepEqual(await checkAdminLogin(emailA, "wrong", ip(i)), { ok: false, error: "invalid" });
      assert.deepEqual(await checkAdminLogin(emailA, GOOD, ip(99)), { ok: false, error: "tooMany" });
      pass("admin: 10 failed tries from 10 different IPs → account locked, even with the right password from a new IP");

      // 2) Admin, per IP: 5 wrong from one IP → that IP is refused, another IP can still log in.
      for (let i = 0; i < 5; i++) await checkAdminLogin(emailB, "wrong", ip(50));
      assert.deepEqual(await checkAdminLogin(emailB, GOOD, ip(50)), { ok: false, error: "tooMany" });
      const other = await checkAdminLogin(emailB, GOOD, ip(51));
      assert.equal(other.ok, true);
      pass("admin: 5 failed tries from one IP → that IP refused; the right password from another IP works");

      // 3) A successful login clears the counters.
      for (let i = 0; i < 4; i++) await checkAdminLogin(emailB, "wrong", ip(52));
      assert.equal((await checkAdminLogin(emailB, GOOD, ip(52))).ok, true);
      assert.equal((await checkAdminLogin(emailB, "wrong", ip(52))).ok, false);
      assert.equal((await checkAdminLogin(emailB, GOOD, ip(52))).ok, true);
      pass("admin: a successful login resets the counters");

      // 4) Customer by phone: 10 wrong → the right password is refused ("rate").
      for (let i = 0; i < 10; i++) assert.deepEqual(await checkCustomerLogin(phone, phone, "wrong"), { ok: false, error: "invalid" });
      assert.deepEqual(await checkCustomerLogin(phone, phone, GOOD), { ok: false, error: "rate" });
      pass("customer: 10 failed tries on a phone → locked (the per-account limit doesn't depend on IP)");

      // 5) Customer by email: own counter, login works, case-insensitive.
      const byEmail = await checkCustomerLogin(null, custEmail.toUpperCase(), GOOD);
      assert.equal(byEmail.ok, true);
      pass("customer: login by email (any case) works and has its own counter");

      // 6) Unknown accounts: same answer, and roughly the same time as a known one (dummy bcrypt).
      const time = async (f: () => Promise<unknown>) => {
        const t = performance.now();
        await f();
        return performance.now() - t;
      };
      await checkCustomerLogin(null, `${run}-warm@example.test`, "x"); // warm up the dummy hash
      const known: number[] = [];
      const unknown: number[] = [];
      for (let i = 0; i < 3; i++) {
        known.push(await time(() => checkCustomerLogin(null, custEmail, "wrong")));
        unknown.push(await time(() => checkCustomerLogin(null, `${run}-nobody${i}@example.test`, "wrong")));
      }
      assert.deepEqual(await checkCustomerLogin(null, `${run}-nobody@example.test`, "x"), { ok: false, error: "invalid" });
      const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
      const ratio = avg(unknown) / avg(known);
      assert.ok(ratio > 0.5 && ratio < 2, `unknown/known time ratio ${ratio.toFixed(2)}`);
      pass(`customer: unknown email → same "invalid" answer, time ratio unknown/known = ${ratio.toFixed(2)} (bcrypt runs for both)`);

      // 7) Logs (fix 7): failed logins are logged with who/where, never the password; customer contacts masked.
      const SECRET = "Typed-Secret-Pass-777";
      const lines: string[] = [];
      const [warn, info] = [console.warn, console.info];
      console.warn = console.info = (l: string) => lines.push(String(l));
      try {
        await checkAdminLogin(`${run}-nobody@example.test`, SECRET, ip(77));
        await checkAdminLogin(emailB, GOOD, ip(78));
        await checkCustomerLogin(null, custEmail, SECRET, ip(79));
      } finally {
        console.warn = warn;
        console.info = info;
      }
      const all = lines.join("\n");
      assert.match(all, /"event":"admin\.login\.failed".*"reason":"unknown_email"/);
      assert.match(all, /"event":"admin\.login\.ok"/);
      assert.match(all, /"event":"customer\.login\.failed".*"account":"s\*\*\*@example\.test"/);
      assert.ok(!all.includes(SECRET) && !all.includes(GOOD), "a password reached the logs");
      assert.ok(!all.includes(custEmail), "customer email not masked");
      pass("logs: failed/ok logins are logged (event, email/masked account, IP); no password, customer email masked");
    },
    async () => {
      await db.delete(schema.users).where(inArray(schema.users.email, [emailA, emailB]));
      await db.delete(schema.customers).where(eq(schema.customers.phone, phone));
      await db.delete(schema.rateLimits).where(or(like(schema.rateLimits.key, `%${run}%`), like(schema.rateLimits.key, `%${phone}%`)));
      return {
        users: (await db.select().from(schema.users).where(like(schema.users.email, `${run}%`))).length,
        customers: (await db.select().from(schema.customers).where(or(eq(schema.customers.phone, phone), like(schema.customers.email, `${run}%`)))).length,
        rateLimits: (await db.select().from(schema.rateLimits).where(or(like(schema.rateLimits.key, `%${run}%`), like(schema.rateLimits.key, `%${phone}%`)))).length,
      };
    },
  );
}

void main();
