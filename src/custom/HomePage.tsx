/**
 * STORE SLOT — the whole home page body (sections, hero, countdown, picks, home-extra).
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `HomePageProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Server Component. Bilingual text: tr(locale)("عربي", "English") from "@/lib/t".
 */
import type { HomePageProps } from "@/core/custom-types";
import { DefaultHomePage } from "@/core/defaults/home-page";

export function HomePage(props: HomePageProps) {
  return <DefaultHomePage {...props} />;
}
