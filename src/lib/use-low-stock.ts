"use client";

import { useLocale } from "next-intl";
import { lowStockHint, type LowStockHint } from "./low-stock";

/**
 * Client hook for the "only N left" hint of the selected variant (or any stock
 * number). Returns null when there's nothing to say. Same rule/text as
 * lowStockHint() on the server. The core message element carries
 * `data-stock-hint` (with `data-left`) so store CSS can restyle it.
 */
export function useLowStock(stock: number | null | undefined, threshold: number): LowStockHint | null {
  return lowStockHint(stock, threshold, useLocale());
}
