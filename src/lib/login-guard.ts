import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import bcrypt from "bcryptjs";
import { clearLimit, hitLimit, isLimited } from "./rate-limit";
import { audit, maskContact } from "./audit";

/**
 * Password checks with brute-force limits, counted in the database (src/lib/rate-limit.ts):
 * - per IP + account: admin 5 failed tries a minute (customers: the per-IP limit in the action)
 * - per account, whatever the IP: 10 failed tries per 15 minutes, so changing IPs gives no extra guesses
 * Unknown accounts take as long as known ones (a bcrypt check against a dummy hash).
 */

export const ADMIN_IP_MAX_ATTEMPTS = 5;
export const ADMIN_IP_WINDOW_MS = 60_000;
export const ACCOUNT_MAX_ATTEMPTS = 10;
export const ACCOUNT_WINDOW_MS = 15 * 60_000;

// bcryptjs directly (same cost as hashPassword in ./auth): ./auth pulls in next/navigation.
const BCRYPT_COST = 12;
const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);
let dummyHash: Promise<string> | undefined;
const dummy = () => (dummyHash ??= bcrypt.hash("dummy-password", BCRYPT_COST));

type AdminUser = typeof schema.users.$inferSelect;

export async function checkAdminLogin(email: string, password: string, ip: string): Promise<{ ok: true; user: AdminUser } | { ok: false; error: "invalid" | "tooMany" }> {
  const ipKey = `admin-login:${ip}:${email}`;
  const accountKey = `admin-login-account:${email}`;
  if ((await isLimited(ipKey, ADMIN_IP_MAX_ATTEMPTS)) || (await isLimited(accountKey, ACCOUNT_MAX_ATTEMPTS))) {
    audit("admin.login.blocked", { email, ip }, "warn");
    return { ok: false, error: "tooMany" };
  }

  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummy()));
  if (!user || !ok || !user.isActive) {
    await hitLimit(ipKey, ADMIN_IP_MAX_ATTEMPTS, ADMIN_IP_WINDOW_MS);
    await hitLimit(accountKey, ACCOUNT_MAX_ATTEMPTS, ACCOUNT_WINDOW_MS);
    audit("admin.login.failed", { email, ip, reason: !user ? "unknown_email" : !ok ? "wrong_password" : "inactive" }, "warn");
    return { ok: false, error: "invalid" };
  }
  await clearLimit(ipKey);
  await clearLimit(accountKey);
  audit("admin.login.ok", { email, ip, role: user.role });
  return { ok: true, user };
}

/** `login` is a phone (any format normalizePhone accepts, done by the caller) or an email. */
export async function checkCustomerLogin(phone: string | null, login: string, password: string, ip = "?"): Promise<{ ok: true; customerId: number } | { ok: false; error: "invalid" | "rate" }> {
  const id = phone ?? login.trim().toLowerCase();
  if (!id) return { ok: false, error: "invalid" };
  const accountKey = `login-account:${id}`;
  if (await isLimited(accountKey, ACCOUNT_MAX_ATTEMPTS)) {
    audit("customer.login.blocked", { account: maskContact(id), ip }, "warn");
    return { ok: false, error: "rate" };
  }

  const c = await db.query.customers.findFirst({
    where: phone ? eq(schema.customers.phone, phone) : eq(schema.customers.email, id),
  });
  // Same bcrypt work with or without an account, so timing doesn't tell which phones/emails exist.
  const ok = await verifyPassword(password, c?.passwordHash ?? (await dummy()));
  if (!c?.passwordHash || !ok) {
    await hitLimit(accountKey, ACCOUNT_MAX_ATTEMPTS, ACCOUNT_WINDOW_MS);
    audit("customer.login.failed", { account: maskContact(id), ip }, "warn");
    return { ok: false, error: "invalid" };
  }
  await clearLimit(accountKey);
  return { ok: true, customerId: c.id };
}
