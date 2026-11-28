/**
 * STORE SLOT — the cart page when the cart is empty.
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `EmptyCartProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Rendered inside a client component: hooks are fine. Bilingual text: tr(locale) from "@/lib/t".
 */
import type { EmptyCartProps } from "@/core/custom-types";
import { DefaultEmptyCart } from "@/core/defaults/client-small";

export function EmptyCart(props: EmptyCartProps) {
  return <DefaultEmptyCart {...props} />;
}
