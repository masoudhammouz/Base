import "server-only";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, schema } from "@/db";

/**
 * Create a customer account, or link one to the guest record of that phone (a guest who
 * ordered before). Nobody proves they own the phone (no OTP), so linking reveals and changes
 * nothing of the guest record: its name and email stay (the account name is kept apart),
 * its notifications stay but are hidden from the account (accountLinkedAt), and its guest
 * orders never show (only orders placed while signed in do).
 * "exists": the phone already has an account or the email is taken (one generic answer).
 */
export async function registerAccount(d: { name: string; phone: string; email: string | null; password: string }): Promise<{ ok: true; id: number } | { ok: false; message: "exists" }> {
  const existing = await db.query.customers.findFirst({ where: eq(schema.customers.phone, d.phone) });
  if (existing?.passwordHash) return { ok: false, message: "exists" };
  if (d.email) {
    const byEmail = await db.query.customers.findFirst({ where: eq(schema.customers.email, d.email) });
    if (byEmail && byEmail.id !== existing?.id) return { ok: false, message: "exists" };
  }
  // Same cost as hashPassword in ./auth (not imported: it pulls in next/navigation).
  const passwordHash = await bcrypt.hash(d.password, 12);
  const now = new Date();
  if (existing) {
    await db
      .update(schema.customers)
      // The email only fills an empty one (guest records have none); the guest name is never touched.
      .set({ passwordHash, accountName: d.name, accountLinkedAt: now, ...(existing.email ? {} : { email: d.email }) })
      .where(eq(schema.customers.id, existing.id));
    return { ok: true, id: existing.id };
  }
  const [c] = await db
    .insert(schema.customers)
    .values({ name: d.name, accountName: d.name, phone: d.phone, email: d.email, passwordHash, accountLinkedAt: now })
    .returning({ id: schema.customers.id });
  return { ok: true, id: c.id };
}
