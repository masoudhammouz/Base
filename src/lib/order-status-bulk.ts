import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { changeOrderStatus, TRANSITIONS, type HistoryVia, type OrderStatus } from "@/lib/orders";
import { autoSendToBosta } from "@/lib/bosta/orders";
import { bostaEnabled } from "@/lib/bosta/client";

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

/**
 * Status change for a list of orders. Each order goes through the same path as the
 * single change on the order page (setOrderStatus): changeOrderStatus(), then
 * autoSendToBosta() for "confirmed". Sequential on purpose (Bosta rate limits).
 * NO auth check here: callers check first (admin: requireUser, Discord: signature + allowlist).
 */
export async function changeStatusForOrders(
  ids: number[],
  to: OrderStatus,
  by: { userId?: string | null; via?: HistoryVia } = {},
): Promise<BulkResult[]> {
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
      await changeOrderStatus(id, to, { userId: by.userId ?? null, via: by.via });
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
  return results;
}
