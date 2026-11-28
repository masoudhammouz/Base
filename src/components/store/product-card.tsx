/**
 * Product cards are a store slot: render `ProductCard` from "@/custom/ProductCard"
 * with data from `toCardData()` (src/core/slot-data.ts). Base's card lives in
 * src/core/defaults/product-card.tsx.
 */
export function ProductGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-5">{children}</div>;
}
