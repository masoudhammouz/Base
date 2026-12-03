"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { schema } from "@/db";
import { requireUser } from "@/lib/auth";
import type { OrderStatus } from "@/lib/orders";
import { changeStatusForOrders, type BulkResult } from "@/lib/order-status-bulk";

export type { BulkResult };

/** Orders per call. The browser sends a bigger selection (max 50) in groups of this size, one after another. */
const MAX_PER_CALL = 4;

const Input = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(MAX_PER_CALL),
  to: z.enum(schema.orderStatus.enumValues),
});

/**
 * Bulk status change. Each order goes through the same path as the single change
 * on the order page (setOrderStatus): changeOrderStatus(), then autoSendToBosta()
 * for "confirmed" — shared with Discord in src/lib/order-status-bulk.ts.
 */
export async function bulkSetOrderStatus(input: { ids: number[]; to: OrderStatus }): Promise<{ results: BulkResult[] } | { error: "invalid" }> {
  const user = await requireUser("staff");
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const ids = [...new Set(parsed.data.ids)];
  const results = await changeStatusForOrders(ids, parsed.data.to, { userId: user.id });
  revalidatePath("/[locale]/admin/(panel)/orders", "layout");
  return { results };
}
