/**
 * STORE SLOT — loading placeholder (cart, checkout).
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `LoaderProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Rendered inside a client component: hooks are fine. Bilingual text: tr(locale) from "@/lib/t".
 */
import type { LoaderProps } from "@/core/custom-types";
import { DefaultLoader } from "@/core/defaults/client-small";

export function Loader(props: LoaderProps) {
  return <DefaultLoader {...props} />;
}
