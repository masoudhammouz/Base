import "server-only";
import { z } from "zod";
import { AuthError, requireUser, type Role } from "./auth";
import { formDataObject } from "./utils";

export type { ActionState } from "./action-types";
import type { ActionState } from "./action-types";

export class UserError extends Error {}

type User = Awaited<ReturnType<typeof requireUser>>;

/**
 * Wraps an admin server action: checks the role, validates FormData with zod,
 * turns known errors into a friendly ActionState.
 */
export function adminAction<S extends z.ZodType>(
  minRole: Role,
  schema: S,
  fn: (data: z.infer<S>, user: User, fd: FormData) => Promise<ActionState | void>,
) {
  return async (_prev: ActionState, fd: FormData): Promise<ActionState> => {
    let user: User;
    try {
      user = await requireUser(minRole);
    } catch (e) {
      if (e instanceof AuthError) return { ok: false, message: "Not allowed / غير مسموح" };
      throw e;
    }
    const parsed = schema.safeParse(formDataObject(fd));
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
      return { ok: false, errors };
    }
    try {
      const res = await fn(parsed.data, user, fd);
      return res ?? { ok: true, at: Date.now() };
    } catch (e) {
      if (e instanceof UserError) return { ok: false, message: e.message };
      // Next.js redirect()/notFound() must bubble up.
      if (e && typeof e === "object" && "digest" in e) throw e;
      console.error(e);
      return { ok: false, message: "Unexpected error / صار خطأ" };
    }
  };
}

/** Common zod helpers for FormData strings. */
export const zf = {
  text: (max = 200) => z.string().trim().max(max),
  required: (max = 200) => z.string().trim().min(1, "مطلوب / Required").max(max),
  optional: (max = 500) => z.string().trim().max(max).transform((v) => (v === "" ? null : v)),
  money: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, "رقم غير صحيح / Invalid number"),
  optionalMoney: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v), "رقم غير صحيح / Invalid number")
    .transform((v) => (v === "" ? null : v)),
  int: z.coerce.number().int(),
  optionalInt: z
    .string()
    .trim()
    .refine((v) => v === "" || /^-?\d+$/.test(v), "رقم غير صحيح")
    .transform((v) => (v === "" ? null : Number(v))),
  bool: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true" || v === "1"),
  url: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => v === "" || /^https?:\/\//i.test(v) || v.startsWith("/"), "رابط غير صحيح / Invalid URL")
    .transform((v) => (v === "" ? null : v)),
  date: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : new Date(v)))
    .refine((v) => v === null || !Number.isNaN(v.getTime()), "تاريخ غير صحيح"),
};
