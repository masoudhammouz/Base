/**
 * STORE SLOT — product card in every grid (home, category, search, sale, related).
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `ProductCardProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Server Component. Bilingual text: tr(locale)("عربي", "English") from "@/lib/t". Show product.pricing as given — it is the checkout price.
 */
import type { ProductCardProps } from "@/core/custom-types";
import { DefaultProductCard } from "@/core/defaults/product-card";

export function ProductCard(props: ProductCardProps) {
  return <DefaultProductCard {...props} />;
}
