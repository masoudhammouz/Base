/**
 * STORE SLOT — the size/color/… pickers on the product page.
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `VariantPickerProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Rendered inside a client component: hooks are fine. Bilingual text: tr(locale) from "@/lib/t". Only render and call onSelect; core owns selection and validation.
 */
import type { VariantPickerProps } from "@/core/custom-types";
import { DefaultVariantPicker } from "@/core/defaults/variant-picker";

export function VariantPicker(props: VariantPickerProps) {
  return <DefaultVariantPicker {...props} />;
}
