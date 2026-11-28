/**
 * STORE SLOT — extra area on the product page, right under the variant pickers.
 * This file belongs to the store copy: the template ships it once (rendering
 * nothing) and never changes it.
 * Props: `ProductHeroExtrasProps` in src/core/custom-types.ts — the product, every
 * variant with its attribute values, stock and price, and the live selection.
 * Rendered inside a client component: hooks are fine. Bilingual text: tr(locale) from "@/lib/t".
 */
import type { ProductHeroExtrasProps } from "@/core/custom-types";

export function ProductHeroExtras(props: ProductHeroExtrasProps) {
  void props;
  return null;
}
