/**
 * Stateless admin session: a signed JWT in an httpOnly cookie.
 * Safe to import from proxy.ts (no DB access here).
 */
import { jwtVerify, SignJWT } from "jose";

export const SESSION_COOKIE = "admin_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

/** sv = the user's session_version when signed (cookies from before it existed count as 0). */
export type SessionPayload = { uid: string; role: "owner" | "admin" | "staff"; sv: number };

/** AUTH_SECRET, checked: every signature (admin and customer sessions, order links) needs it. */
export function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET must be set (32+ chars)");
  return secret;
}

function key() {
  return new TextEncoder().encode(authSecret());
}

export async function signSession(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(key());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    const sv = Number(payload.sv ?? 0);
    return { uid: String(payload.uid), role: payload.role as SessionPayload["role"], sv: Number.isInteger(sv) ? sv : -1 };
  } catch {
    return null;
  }
}
