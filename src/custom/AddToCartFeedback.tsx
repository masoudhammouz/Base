/**
 * STORE SLOT — what happens after a successful add to cart (toast, fly-to-cart animation…).
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `AddToCartFeedbackProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Rendered inside a client component: hooks are fine. Bilingual text: tr(locale) from "@/lib/t". Mounted once per add; call onDone when finished.
 */
import type { AddToCartFeedbackProps } from "@/core/custom-types";
import { DefaultAddToCartFeedback } from "@/core/defaults/client-small";

export function AddToCartFeedback(props: AddToCartFeedbackProps) {
  return <DefaultAddToCartFeedback {...props} />;
}
