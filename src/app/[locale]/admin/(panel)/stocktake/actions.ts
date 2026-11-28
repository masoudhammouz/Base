"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { eq, sql } from "drizzle-orm";
import { adminAction, UserError } from "@/lib/action";
import { AuthError, requireUser } from "@/lib/auth";
import * as st from "@/lib/stocktake";

export type CountResult =
  | { ok: true; variantId: number; stock: number; diff: number }
  | { ok: false; message: string; variantId: number; stock?: number; diff?: number };

export type UndoActionResult = ({ ok: true } & st.UndoResult) | { ok: false; message: string };

const id = z.number().int().positive();

function errorMessage(e: unknown) {
  if (e instanceof AuthError) return "غير مسموح / Not allowed";
  if (e instanceof UserError) return e.message;
  console.error(e);
  return "صار خطأ، جرّب كمان مرة / Something went wrong, try again";
}

/** Current stock + session diff, so the client can resync after an error. */
async function currentState(sessionId: number, variantId: number) {
  try {
    const [v] = await db
      .select({
        stock: schema.productVariants.stockQuantity,
        diff: sql<number>`(select coalesce(sum(quantity), 0)::int from ${schema.stockMovements} m
                           where m.stocktake_session_id = ${sessionId} and m.variant_id = ${variantId})`,
      })
      .from(schema.productVariants)
      .where(eq(schema.productVariants.id, variantId));
    return v ?? {};
  } catch {
    return {};
  }
}

/** +/− (delta is ±1…±50). */
export async function changeStock(variantId: number, delta: number, sessionId: number): Promise<CountResult> {
  try {
    const user = await requireUser("staff");
    const p = z.object({ variantId: id, sessionId: id, delta: z.number().int().min(-st.MAX_TAP_DELTA).max(st.MAX_TAP_DELTA) }).safeParse({ variantId, delta, sessionId });
    if (!p.success || p.data.delta === 0) throw new UserError("Invalid change");
    return { ok: true, ...(await st.changeStock(user.id, p.data.sessionId, p.data.variantId, p.data.delta)) };
  } catch (e) {
    return { ok: false, message: errorMessage(e), variantId, ...(await currentState(sessionId, variantId)) };
  }
}

/** Exact typed count. */
export async function setStock(variantId: number, exact: number, sessionId: number): Promise<CountResult> {
  try {
    const user = await requireUser("staff");
    const p = z.object({ variantId: id, sessionId: id, exact: z.number().int().min(0).max(st.MAX_STOCK) }).safeParse({ variantId, exact, sessionId });
    if (!p.success) throw new UserError("رقم غير صحيح / Invalid number");
    return { ok: true, ...(await st.setStock(user.id, p.data.sessionId, p.data.variantId, p.data.exact)) };
  } catch (e) {
    return { ok: false, message: errorMessage(e), variantId, ...(await currentState(sessionId, variantId)) };
  }
}

export async function undoLast(sessionId: number): Promise<UndoActionResult> {
  try {
    const user = await requireUser("staff");
    const sid = id.parse(sessionId);
    const res = await st.undoLast(user.id, sid);
    revalidatePath("/[locale]/admin/(panel)/stocktake", "page");
    return { ok: true, ...res };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function markChecked(sessionId: number, productId: number, checked: boolean): Promise<{ ok: boolean; message?: string }> {
  try {
    const user = await requireUser("staff");
    const p = z.object({ sessionId: id, productId: id, checked: z.boolean() }).parse({ sessionId, productId, checked });
    await st.markChecked(user.id, p.sessionId, p.productId, p.checked);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export const startSessionAction = adminAction(
  "staff",
  z.object({ name: z.string().trim().max(120).optional(), locale: z.string().max(5) }),
  async (d, user) => {
    await st.startSession(user.id, d.name);
    redirect(`/${d.locale === "en" ? "en" : "ar"}/admin/stocktake`);
  },
);

export const closeSessionAction = adminAction(
  "staff",
  z.object({ sessionId: z.coerce.number().int().positive(), note: z.string().trim().max(500).optional(), locale: z.string().max(5) }),
  async (d) => {
    await st.closeSession(d.sessionId, d.note);
    redirect(`/${d.locale === "en" ? "en" : "ar"}/admin/stocktake/session/${d.sessionId}`);
  },
);
