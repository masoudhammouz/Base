/**
 * STORE SLOT — extra fonts. This file belongs to the store copy: the template
 * ships it once (no extra fonts) and never changes it.
 *
 * Base uses the font chosen in admin → Settings → Look & colors. To add your own,
 * load it with next/font and expose it as a CSS variable, e.g.:
 *
 *   import { Anton } from "next/font/google";
 *   const display = Anton({ subsets: ["latin"], weight: "400", variable: "--font-display" });
 *   export const fonts: StoreFonts = { className: display.variable };
 *
 * then use `var(--font-display)` in theme.css. Set `bodyFamily` to replace the
 * body font, e.g. bodyFamily: "var(--font-display)".
 */
import type { StoreFonts } from "@/core/custom-types";

export const fonts: StoreFonts = { className: "" };
