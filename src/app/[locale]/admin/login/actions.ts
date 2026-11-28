"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";

export type LoginState = { error?: "invalid" | "tooMany"; email?: string } | undefined;

const LoginSchema = z.object({
  email: z.email().max(160).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1).max(200),
  locale: z.enum(["ar", "en"]),
  next: z.string().optional(),
});

// Simple in-memory brute-force guard (per server instance).
const attempts = new Map<string, { count: number; until: number }>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 60_000;

// Used to keep timing similar when the email doesn't exist.
let dummyHash: string | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "invalid", email: String(formData.get("email") ?? "").slice(0, 160) };
  const { email, password, locale, next } = parsed.data;

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const key = `${ip}:${email}`;
  const now = Date.now();
  const entry = attempts.get(key);
  if (entry && entry.until > now && entry.count >= MAX_ATTEMPTS) return { error: "tooMany", email };

  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  dummyHash ??= await hashPassword("dummy-password");
  const ok = await verifyPassword(password, user?.passwordHash ?? dummyHash);

  if (!user || !ok || !user.isActive) {
    const fresh = !entry || entry.until <= now;
    attempts.set(key, { count: fresh ? 1 : entry.count + 1, until: fresh ? now + WINDOW_MS : entry.until });
    return { error: "invalid", email };
  }

  attempts.delete(key);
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
