import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SessionPayload } from "./session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The admin user a verified session cookie belongs to, re-checked against the DB:
 * disabled users and cookies signed before the last logout / password change
 * (older session_version) get null.
 */
export async function sessionUser(session: SessionPayload | null) {
  if (!session || !UUID.test(session.uid)) return null;
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, session.uid),
    columns: { id: true, name: true, email: true, role: true, isActive: true, sessionVersion: true },
  });
  if (!user?.isActive || user.sessionVersion !== session.sv) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive };
}

/** Ends every session of this admin user (all devices): logout, password change. */
export async function revokeUserSessions(userId: string) {
  if (!UUID.test(userId)) return;
  await db
    .update(schema.users)
    .set({ sessionVersion: sql`${schema.users.sessionVersion} + 1` })
    .where(eq(schema.users.id, userId));
}
