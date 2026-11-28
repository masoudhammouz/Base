import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, schema } from "@/db";
import { SESSION_COOKIE, SESSION_MAX_AGE, signSession, verifySession } from "./session";

export type Role = "owner" | "admin" | "staff";

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function createSession(user: { id: string; role: Role }) {
  const token = await signSession({ uid: user.id, role: user.role });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    // Secure cookies only work over https; local `npm start` runs on http.
    secure: (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The logged-in admin user, re-checked against the DB (disabled users are kicked out). */
export const getCurrentUser = cache(async () => {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session || !UUID.test(session.uid)) return null;
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, session.uid),
    columns: { id: true, name: true, email: true, role: true, isActive: true },
  });
  return user?.isActive ? user : null;
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const rank: Record<Role, number> = { staff: 1, admin: 2, owner: 3 };

export class AuthError extends Error {}

/** Use at the top of EVERY admin server action / route handler. */
export async function requireUser(minRole: Role = "staff") {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("unauthenticated");
  if (rank[user.role] < rank[minRole]) throw new AuthError("forbidden");
  return user;
}

/** For admin PAGES: redirects instead of throwing. */
export async function requirePageUser(locale: string, minRole: Role = "staff") {
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/admin/login`);
  if (rank[user.role] < rank[minRole]) redirect(`/${locale}/admin`);
  return user;
}

export function hasRole(user: { role: Role }, minRole: Role) {
  return rank[user.role] >= rank[minRole];
}
