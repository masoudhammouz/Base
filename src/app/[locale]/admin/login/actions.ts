"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { clearLimit, clientIp, hitLimit, isLimited } from "@/lib/rate-limit";

export type LoginState = { error?: "invalid" | "tooMany"; email?: string } | undefined;

const LoginSchema = z.object({
  email: z.email().max(160).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1).max(200),
  locale: z.enum(["ar", "en"]),
  next: z.string().optional(),
});

// Brute-force guard: failed attempts per IP + email, counted in the database
// (src/lib/rate-limit.ts), so it holds across all server instances.
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 60_000;

// Used to keep timing similar when the email doesn't exist.
let dummyHash: string | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "invalid", email: String(formData.get("email") ?? "").slice(0, 160) };
  const { email, password, locale, next } = parsed.data;

  const key = `admin-login:${await clientIp()}:${email}`;
  if (await isLimited(key, MAX_ATTEMPTS)) return { error: "tooMany", email };

  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  dummyHash ??= await hashPassword("dummy-password");
  const ok = await verifyPassword(password, user?.passwordHash ?? dummyHash);

  if (!user || !ok || !user.isActive) {
    await hitLimit(key, MAX_ATTEMPTS, WINDOW_MS);
    return { error: "invalid", email };
  }

  await clearLimit(key);
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  await createSession({ id: user.id, role: user.role });

  // Only allow redirects back into this store's admin area.
  const safeNext = next && /^\/(ar|en)\/admin(\/[\w\-/]*)?$/.test(next) ? next : `/${locale}/admin`;
  redirect(safeNext);
}

export async function logout(formData: FormData) {
  await destroySession();
  const locale = formData.get("locale") === "en" ? "en" : "ar";
  redirect(`/${locale}/admin/login`);
}
