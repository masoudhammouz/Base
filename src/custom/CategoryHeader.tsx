/**
 * STORE SLOT — title area at the top of a category page.
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `CategoryHeaderProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Server Component. Bilingual text: tr(locale)("عربي", "English") from "@/lib/t".
 */
import type { CategoryHeaderProps } from "@/core/custom-types";
import { DefaultCategoryHeader } from "@/core/defaults/small";

export function CategoryHeader(props: CategoryHeaderProps) {
  return <DefaultCategoryHeader {...props} />;
}
