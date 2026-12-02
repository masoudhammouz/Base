import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { db, schema } from "@/db";
import { authSecret } from "./session";

const COOKIE = "customer_session";
const MAX_AGE = 60 * 60 * 24 * 60; // 60 days

function key() {
  // Same key as before when AUTH_SECRET is set (sessions stay valid); refuses to sign without it.
  return new TextEncoder().encode(`${authSecret()}:customer`);
}

export async function createCustomerSession(customerId: number) {
  const token = await new SignJWT({ cid: customerId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroyCustomerSession() {
  (await cookies()).delete(COOKIE);
}

export const getCurrentCustomer = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    const id = Number(payload.cid);
    if (!Number.isInteger(id)) return null;
    const c = await db.query.customers.findFirst({
      where: eq(schema.customers.id, id),
      columns: { id: true, name: true, phone: true, email: true, passwordHash: true },
    });
    return c?.passwordHash ? { id: c.id, name: c.name, phone: c.phone, email: c.email } : null;
  } catch {
    return null;
  }
});
