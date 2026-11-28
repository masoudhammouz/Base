/**
 * STORE SLOT — the 404 page body.
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `NotFoundProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Server Component. Bilingual text: tr(locale)("عربي", "English") from "@/lib/t".
 */
import type { NotFoundProps } from "@/core/custom-types";
import { DefaultNotFound } from "@/core/defaults/small";

export function NotFound(props: NotFoundProps) {
  return <DefaultNotFound {...props} />;
}
