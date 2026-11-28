/**
 * STORE SLOT — the bar above the header (messages from admin → Home page).
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `AnnouncementBarProps` in src/core/custom-types.ts (all data comes from core; don't query the DB here).
 * Server Component. Bilingual text: tr(locale)("عربي", "English") from "@/lib/t".
 */
import type { AnnouncementBarProps } from "@/core/custom-types";
import { DefaultAnnouncementBar } from "@/core/defaults/announcement-bar";

export function AnnouncementBar(props: AnnouncementBarProps) {
  return <DefaultAnnouncementBar {...props} />;
}
