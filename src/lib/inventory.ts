import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type DbOrTx = typeof db | Tx;

export class OutOfStockError extends Error {
  constructor(public variantId: number, public available: number) {
    super(`Variant ${variantId} out of stock (available ${available})`);
  }
}

export type MoveStockInput = {
  variantId: number;
  /** Signed: +5 adds, -2 removes. */
  delta: number;
  type: (typeof schema.stockMovementType.enumValues)[number];
  unitCost?: string | null;
  supplierId?: number | null;
  orderId?: number | null;
  note?: string | null;
  userId?: string | null;
  stocktakeSessionId?: number | null;
  revertsMovementId?: number | null;
};

/**
 * THE ONLY way stock changes. Atomic: the UPDATE refuses to go below zero,
 * so two customers can never buy the last piece at the same time.
 * Always call inside a transaction together with the business change.
 */
export async function moveStock(tx: DbOrTx, m: MoveStockInput): Promise<number> {
  if (m.delta === 0) {
    const v = await tx.query.productVariants.findFirst({ where: eq(schema.productVariants.id, m.variantId) });
    return v?.stockQuantity ?? 0;
  }
  const v = schema.productVariants;
  const [row] = await tx
    .update(v)
    .set({ stockQuantity: sql`${v.stockQuantity} + ${m.delta}` })
    .where(and(eq(v.id, m.variantId), sql`${v.stockQuantity} + ${m.delta} >= 0`))
    .returning({ stock: v.stockQuantity });

  if (!row) {
    const current = await tx.query.productVariants.findFirst({ where: eq(v.id, m.variantId) });
    throw new OutOfStockError(m.variantId, current?.stockQuantity ?? 0);
  }

  await tx.insert(schema.stockMovements).values({
    variantId: m.variantId,
    type: m.type,
    quantity: m.delta,
    stockAfter: row.stock,
    unitCost: m.unitCost ?? null,
    supplierId: m.supplierId ?? null,
    orderId: m.orderId ?? null,
    note: m.note ?? null,
    userId: m.userId ?? null,
    stocktakeSessionId: m.stocktakeSessionId ?? null,
    revertsMovementId: m.revertsMovementId ?? null,
  });
  return row.stock;
}
