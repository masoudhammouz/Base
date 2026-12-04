"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { createSession, destroySession } from "@/lib/auth";
import { clientIp } from "@/lib/rate-limit";
import { checkAdminLogin } from "@/lib/login-guard";

export type LoginState = { error?: "invalid" | "tooMany"; email?: string } | undefined;

const LoginSchema = z.object({
  email: z.email().max(160).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1).max(200),
  locale: z.enum(["ar", "en"]),
  next: z.string().optional(),
});

// Brute-force guard (per IP + email, and per account whatever the IP):
// src/lib/login-guard.ts, counted in the database so it holds across all server instances.

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "invalid", email: String(formData.get("email") ?? "").slice(0, 160) };
  const { email, password, locale, next } = parsed.data;

  const r = await checkAdminLogin(email, password, await clientIp());
  if (!r.ok) return { error: r.error, email };
  const user = r.user;

  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  await createSession({ id: user.id, role: user.role, sessionVersion: user.sessionVersion });

  // Only allow redirects back into this store's admin area.
  const safeNext = next && /^\/(ar|en)\/admin(\/[\w\-/]*)?$/.test(next) ? next : `/${locale}/admin`;
  redirect(safeNext);
}

export async function logout(formData: FormData) {
  await destroySession();
  const locale = formData.get("locale") === "en" ? "en" : "ar";
  redirect(`/${locale}/admin/login`);
}
