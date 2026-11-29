/**
 * STORE SLOT — light/dark toggle (sun/moon button). Core also passes it to the
 * Header slot as `themeToggle` (null while admin → Settings → Look & colors has it off).
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `ThemeToggleProps` in src/core/custom-types.ts. Helpers: `setTheme`,
 * `useIsDark` from "@/core/defaults/theme-toggle" (client components).
 */
import type { ThemeToggleProps } from "@/core/custom-types";
import { DefaultThemeToggle } from "@/core/defaults/theme-toggle";

export function ThemeToggle(props: ThemeToggleProps) {
  return <DefaultThemeToggle {...props} />;
}
