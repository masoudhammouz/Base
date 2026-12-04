/**
 * DB test for registering on a phone that already has a guest record (security fix 5):
 * the guest record's name/email are not overwritten, its notifications are kept but hidden
 * from the new account, the account shows the name typed at registration.
 *
 * Creates its own customers / notifications (SECTEST-…) and deletes them at the end.
 *   TEST_DB_HOST=<dev DB host> npx tsx --conditions=react-server scripts/test-register-guards.ts
 */
import { runChecks } from "./dev-db-test";
import assert from "node:assert/strict";

async function main() {
  const { db, schema } = await import("../src/db");
  const { registerAccount } = await import("../src/lib/customer-register");
  const { signCustomerToken, customerForToken, visibleNotifications } = await import("../src/lib/customer-auth");
  const { eq, inArray, like } = await import("drizzle-orm");

  const run = `sectest-${Date.now()}`;
  const rnd = () => `0590${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  const [pGuest, pGuest2, pNew, pOld, pOther] = [rnd(), rnd(), rnd(), rnd(), rnd()];
  const phones = [pGuest, pGuest2, pNew, pOld, pOther];
  const N = schema.customerNotifications;
  const visible = async (c: { id: number; linkedAt?: Date | null }) => (await db.select().from(N).where(visibleNotifications(c))).length;
  const dayAgo = new Date(Date.now() - 86400_000);

  await runChecks(
    "register on a guest phone (fix 5)",
    async (pass) => {
      // The real phone owner ordered as a guest; an old notification sits on that record.
      const [guest] = await db.insert(schema.customers).values({ name: `Real Owner ${run}`, phone: pGuest }).returning();
      await db.insert(N).values({ customerId: guest.id, titleAr: "طلبك #1: مؤكد", titleEn: "Order #1: Confirmed", bodyAr: "ملاحظة الأدمن", createdAt: dayAgo });

      // Someone else registers with that phone.
      const r = await registerAccount({ name: "Someone Else", phone: pGuest, email: `${run}@example.test`, password: "Pass-123456" });
      assert.ok(r.ok && r.id === guest.id);
      const row = (await db.query.customers.findFirst({ where: eq(schema.customers.id, guest.id) }))!;
      assert.equal(row.name, `Real Owner ${run}`);
      assert.equal(row.accountName, "Someone Else");
      assert.ok(row.passwordHash && row.accountLinkedAt);
      assert.equal(row.email, `${run}@example.test`);
      pass("guest record linked: its name is NOT overwritten; the typed name is kept apart (account_name); empty email filled");

      assert.equal((await db.select().from(N).where(eq(N.customerId, guest.id))).length, 1);
      pass("the guest's notifications are NOT deleted");

      const me = await customerForToken(await signCustomerToken(guest.id));
      assert.equal(me?.name, "Someone Else");
      assert.equal(await visible(me!), 0);
      pass("the new account sees its own name (not the guest's) and none of the guest-time notifications");

      await db.insert(N).values({ customerId: guest.id, titleAr: "جديد", titleEn: "New" });
      assert.equal(await visible(me!), 1);
      pass("notifications created after linking are shown");

      // Generic answers.
      assert.deepEqual(await registerAccount({ name: "X", phone: pGuest, email: null, password: "Pass-123456" }), { ok: false, message: "exists" });
      assert.deepEqual(await registerAccount({ name: "X", phone: pOther, email: `${run}@example.test`, password: "Pass-123456" }), { ok: false, message: "exists" });
      pass("phone already registered / email taken → the same generic 'exists' answer");

      // A guest record that already has an email keeps it.
      const [g2] = await db.insert(schema.customers).values({ name: `Guest2 ${run}`, phone: pGuest2, email: `${run}-kept@example.test` }).returning();
      assert.ok((await registerAccount({ name: "Y", phone: pGuest2, email: `${run}-new@example.test`, password: "Pass-123456" })).ok);
      const g2row = (await db.query.customers.findFirst({ where: eq(schema.customers.id, g2.id) }))!;
      assert.equal(g2row.email, `${run}-kept@example.test`);
      assert.equal(g2row.name, `Guest2 ${run}`);
      pass("a guest email that exists is never overwritten");

      // Brand-new phone: one record, typed name in both fields.
      const n = await registerAccount({ name: "New Person", phone: pNew, email: null, password: "Pass-123456" });
      assert.ok(n.ok);
      const nrow = (await db.query.customers.findFirst({ where: eq(schema.customers.phone, pNew) }))!;
      assert.equal(nrow.name, "New Person");
      assert.equal((await customerForToken(await signCustomerToken(nrow.id)))?.name, "New Person");
      pass("a new phone creates a normal account");

      // Accounts from before this change (no account_linked_at): everything still shows, unchanged.
      const [old] = await db.insert(schema.customers).values({ name: `Old ${run}`, phone: pOld, passwordHash: "x" }).returning();
      await db.insert(N).values({ customerId: old.id, titleAr: "قديم", titleEn: "Old", createdAt: dayAgo });
      const oldMe = await customerForToken(await signCustomerToken(old.id));
      assert.equal(oldMe?.name, `Old ${run}`);
      assert.equal(await visible(oldMe!), 1);
      pass("existing accounts (registered before this change) see all their notifications, as before");
    },
    async () => {
      await db.delete(schema.customers).where(inArray(schema.customers.phone, phones)); // notifications cascade
      return {
        customers: (await db.select().from(schema.customers).where(inArray(schema.customers.phone, phones))).length,
        customersByName: (await db.select().from(schema.customers).where(like(schema.customers.name, `%${run}%`))).length,
      };
    },
  );
}

void main();
