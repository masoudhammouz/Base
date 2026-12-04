import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { db, schema } from "@/db";
import { authSecret } from "./session";

const COOKIE = "customer_session";
const MAX_AGE = 60 * 60 * 24 * 60; // 60 days

function key() {
  // Same key as before when AUTH_SECRET is set (sessions stay valid); refuses to sign without it.
  return new TextEncoder().encode(`${authSecret()}:customer`);
}

/** Signed session token; sv = the customer's session_version now (bumped on logout / password change). */
export async function signCustomerToken(customerId: number) {
  const c = await db.query.customers.findFirst({ where: eq(schema.customers.id, customerId), columns: { sessionVersion: true } });
  return new SignJWT({ cid: customerId, sv: c?.sessionVersion ?? 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
}

export async function createCustomerSession(customerId: number) {
  const token = await signCustomerToken(customerId);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

/**
 * The registered customer a session token belongs to, or null: bad signature, guest
 * record, or a token signed before the last logout / password change (cookies from
 * before session_version existed count as 0).
 */
export async function customerForToken(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    const id = Number(payload.cid);
    const sv = Number(payload.sv ?? 0);
    if (!Number.isInteger(id) || !Number.isInteger(sv)) return null;
    const c = await db.query.customers.findFirst({
      where: eq(schema.customers.id, id),
      columns: { id: true, name: true, phone: true, email: true, passwordHash: true, sessionVersion: true },
    });
    return c?.passwordHash && c.sessionVersion === sv ? { id: c.id, name: c.name, phone: c.phone, email: c.email } : null;
  } catch {
    return null;
  }
}

/** Ends every session of this customer (all devices). */
export async function revokeCustomerSessions(customerId: number) {
  await db
    .update(schema.customers)
    .set({ sessionVersion: sql`${schema.customers.sessionVersion} + 1` })
    .where(eq(schema.customers.id, customerId));
}

/** Logout: ends this customer's sessions on every device, then drops the cookie. */
export async function destroyCustomerSession() {
  const jar = await cookies();
  const c = await customerForToken(jar.get(COOKIE)?.value);
  if (c) await revokeCustomerSessions(c.id);
  jar.delete(COOKIE);
}

export const getCurrentCustomer = cache(async () => customerForToken((await cookies()).get(COOKIE)?.value));
