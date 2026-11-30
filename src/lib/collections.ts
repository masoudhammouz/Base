import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Set exactly these collections on a product (unknown ids are ignored). Caller checks the role. */
export async function replaceProductCollections(tx: Tx | typeof db, productId: number, collectionIds: number[]) {
  const ids = [...new Set(collectionIds.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
  await tx.delete(schema.productCollections).where(eq(schema.productCollections.productId, productId));
  if (!ids.length) return;
  const valid = await tx.select({ id: schema.collections.id }).from(schema.collections).where(inArray(schema.collections.id, ids));
  if (valid.length) {
    await tx.insert(schema.productCollections).values(valid.map((c) => ({ productId, collectionId: c.id }))).onConflictDoNothing();
  }
}
