/**
 * Limits on orders placed from the website (not manual admin orders), so fake
 * orders can't lock the whole stock: stock is taken when the order is placed.
 * Pure (no DB), shared by the checkout action and its tests.
 */

/** Pieces of one variant in one order. */
export const MAX_QTY_PER_LINE = 10;
/** Pieces in one order, all lines together. */
export const MAX_PIECES_PER_ORDER = 20;
/** Website orders still "pending" (not confirmed/cancelled yet) per phone number. */
export const MAX_PENDING_PER_PHONE = 3;

export type CartLimitError = "line" | "total";

/** null when the cart is within the limits. The same variant on two lines counts as one line. */
export function checkCartLimits(lines: { variantId: number; qty: number }[]): CartLimitError | null {
  const perVariant = new Map<number, number>();
  let total = 0;
  for (const l of lines) {
    perVariant.set(l.variantId, (perVariant.get(l.variantId) ?? 0) + l.qty);
    total += l.qty;
  }
  for (const qty of perVariant.values()) if (qty > MAX_QTY_PER_LINE) return "line";
  return total > MAX_PIECES_PER_ORDER ? "total" : null;
}
