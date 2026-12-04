/**
 * DB test for session revocation (security fix 4, session_version):
 *   a cookie stops working after logout / password change, on every device;
 *   cookies signed before this change (no version) still work until then.
 *
 * Creates its own admin user / customers (SECTEST-…) and deletes them at the end.
 *   TEST_DB_HOST=<dev DB host> npx tsx --conditions=react-server scripts/test-session-guards.ts
 */
import { runChecks } from "./dev-db-test";
import assert from "node:assert/strict";

async function main() {
  const { db, schema } = await import("../src/db");
  const { signSession, verifySession, authSecret } = await import("../src/lib/session");
  const { sessionUser, revokeUserSessions } = await import("../src/lib/admin-session");
  const { signCustomerToken, customerForToken, revokeCustomerSessions } = await import("../src/lib/customer-auth");
  const { SignJWT } = await import("jose");
  const { eq, inArray, like } = await import("drizzle-orm");

  const run = `sectest-${Date.now()}`;
  const email = `${run}@example.test`;
  const rnd = () => `0590${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  const phone = rnd();
  const guestPhone = rnd();
  const legacy = (claims: Record<string, unknown>, secret: string) =>
    new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(secret));

  await runChecks(
    "session revocation (fix 4)",
    async (pass) => {
      const [u] = await db.insert(schema.users).values({ name: run, email, passwordHash: "x", role: "staff" }).returning();
      const admin = async (token: string) => sessionUser(await verifySession(token));

      // Admin
      const phoneA = await signSession({ uid: u.id, role: "staff", sv: 0 }); // "device 1"
      const laptop = await signSession({ uid: u.id, role: "staff", sv: 0 }); // "device 2"
      const old = await legacy({ uid: u.id, role: "staff" }, authSecret()); // cookie from before this release
      assert.equal((await admin(phoneA))?.id, u.id);
      assert.equal((await admin(old))?.id, u.id);
      pass("admin: current cookies and cookies from before this release (no version) work");

      await revokeUserSessions(u.id); // = logout on one device
      assert.equal(await admin(phoneA), null);
      assert.equal(await admin(laptop), null);
      assert.equal(await admin(old), null);
      pass("admin: after logout, the same cookie no longer works, on every device");

      const fresh = await signSession({ uid: u.id, role: "staff", sv: 1 });
      assert.equal((await admin(fresh))?.id, u.id);
      await revokeUserSessions(u.id); // = password changed in Admin → Users
      assert.equal(await admin(fresh), null);
      pass("admin: a new login works; changing the password ends it");

      const forged = await signSession({ uid: u.id, role: "staff", sv: 99 });
      assert.equal(await admin(forged), null);
      await db.update(schema.users).set({ isActive: false }).where(eq(schema.users.id, u.id));
      assert.equal(await admin(await signSession({ uid: u.id, role: "staff", sv: 2 })), null);
      pass("admin: a wrong version or a disabled user is refused");

      // Customer
      const [c] = await db.insert(schema.customers).values({ name: run, phone, passwordHash: "x" }).returning();
      const t1 = await signCustomerToken(c.id);
      const oldC = await legacy({ cid: c.id }, `${authSecret()}:customer`);
      assert.equal((await customerForToken(t1))?.id, c.id);
      assert.equal((await customerForToken(oldC))?.id, c.id);
      await revokeCustomerSessions(c.id); // = customer logout
      assert.equal(await customerForToken(t1), null);
      assert.equal(await customerForToken(oldC), null);
      const t2 = await signCustomerToken(c.id);
      assert.equal((await customerForToken(t2))?.id, c.id);
      pass("customer: logout ends old cookies (also pre-release ones); a new login works");

      const [g] = await db.insert(schema.customers).values({ name: run, phone: guestPhone }).returning();
      assert.equal(await customerForToken(await signCustomerToken(g.id)), null);
      assert.equal(await customerForToken("not-a-token"), null);
      pass("customer: guest records and bad tokens are refused");
    },
    async () => {
      await db.delete(schema.users).where(eq(schema.users.email, email));
      await db.delete(schema.customers).where(inArray(schema.customers.phone, [phone, guestPhone]));
      return {
        users: (await db.select().from(schema.users).where(like(schema.users.email, `${run}%`))).length,
        customers: (await db.select().from(schema.customers).where(inArray(schema.customers.phone, [phone, guestPhone]))).length,
      };
    },
  );
}

void main();
