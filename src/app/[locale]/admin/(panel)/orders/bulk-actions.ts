"use server";

import { revalidatePath } from "next/cache";
import { inArray, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { changeOrderStatus, TRANSITIONS, type OrderStatus } from "@/lib/orders";
import { autoSendToBosta } from "@/lib/bosta/orders";
import { bostaEnabled } from "@/lib/bosta/client";

/** Orders per call. The browser sends a bigger selection (max 50) in groups of this size, one after another. */
const MAX_PER_CALL = 4;

export type BulkResult = {
  id: number;
  orderNumber: number | null;
  /** done = status changed; skipped = not allowed / already there; failed = error. */
  outcome: "done" | "skipped" | "failed";
  reason?: "not_found" | "same" | "transition" | "error";
  from?: OrderStatus;
  /** Status changed but the automatic Bosta send failed (saved on the order, as for a single change). */
  bostaError?: string;
};

const Input = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(MAX_PER_CALL),
  to: z.enum(schema.orderStatus.enumValues),
});

/**
 * Bulk status change. Each order goes through the same path as the single change
 * on the order page (setOrderStatus): changeOrderStatus(), then autoSendToBosta()
 * for "confirmed". Sequential on purpose (Bosta rate limits).
 */
export async function bulkSetOrderStatus(input: { ids: number[]; to: OrderStatus }): Promise<{ results: BulkResult[] } | { error: "invalid" }> {
  const user = await requireUser("staff");
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const ids = [...new Set(parsed.data.ids)];
  const to = parsed.data.to;

  const o = schema.orders;
  const rows = await db.select({ id: o.id, orderNumber: o.orderNumber, status: o.status }).from(o).where(inArray(o.id, ids));

  const results: BulkResult[] = [];
  for (const id of ids) {
    const row = rows.find((r) => r.id === id);
    if (!row) {
      results.push({ id, orderNumber: null, outcome: "skipped", reason: "not_found" });
      continue;
    }
    const base = { id, orderNumber: row.orderNumber, from: row.status };
    if (row.status === to) {
      results.push({ ...base, outcome: "skipped", reason: "same" });
      continue;
    }
    if (!TRANSITIONS[row.status].includes(to)) {
      results.push({ ...base, outcome: "skipped", reason: "transition" });
      continue;
    }
    try {
      await changeOrderStatus(id, to, { userId: user.id });
    } catch (e) {
      console.error(`[bulk-status] order ${id} → ${to}:`, e);
      // The status may have changed meanwhile (changeOrderStatus re-checks under a row lock).
      const msg = String((e as Error)?.message ?? "");
      results.push({ ...base, outcome: msg.startsWith("Cannot go from") ? "skipped" : "failed", reason: msg.startsWith("Cannot go from") ? "transition" : "error" });
      continue;
    }
    const res: BulkResult = { ...base, outcome: "done" };
    if (to === "confirmed") {
      await autoSendToBosta(id); // never throws; failures are saved on the order
      if (bostaEnabled()) {
        const [after] = await db.select({ bostaOrderId: o.bostaOrderId, bostaError: o.bostaError }).from(o).where(eq(o.id, id));
        if (after && !after.bostaOrderId && after.bostaError) res.bostaError = after.bostaError.slice(0, 300);
      }
    }
    results.push(res);
  }

  revalidatePath("/[locale]/admin/(panel)/orders", "layout");
  return { results };
}
