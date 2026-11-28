/**
 * STORE SLOT — site header (logo, menu, search, account, cart). Keep data-cart-icon on your cart link.
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `HeaderProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Server Component. Bilingual text: tr(locale)("عربي", "English") from "@/lib/t".
 */
import type { HeaderProps } from "@/core/custom-types";
import { DefaultHeader } from "@/core/defaults/header";

export function Header(props: HeaderProps) {
  return <DefaultHeader {...props} />;
}
