/**
 * STORE SLOT — site footer.
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `FooterProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Server Component. Bilingual text: tr(locale)("عربي", "English") from "@/lib/t".
 */
import type { FooterProps } from "@/core/custom-types";
import { DefaultFooter } from "@/core/defaults/footer";

export function Footer(props: FooterProps) {
  return <DefaultFooter {...props} />;
}
