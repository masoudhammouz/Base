/**
 * Store body fonts (admin → Settings → Look & colors), self-hosted by next/font.
 *
 * - Only the arabic + latin subsets, and only the weights the UI renders:
 *   400 (normal), 500 (font-medium), 700 (font-bold, and font-semibold, which has
 *   always rendered as 700 because 600 is not loaded — keep it that way).
 * - IBM Plex Sans Arabic is the default font, so it is preloaded on every page.
 *   Cairo / Tajawal are only declared: the browser downloads them only when a
 *   store picks one (no preload, so the files aren't wasted on every other store).
 * - next/font also adds a size-adjusted local fallback, so text doesn't jump when
 *   the web font arrives.
 */
import { Cairo, Heebo, IBM_Plex_Sans_Arabic, Tajawal } from "next/font/google";

const plex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700"],
  display: "swap",
  preload: true,
  variable: "--font-plex",
});

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
  variable: "--font-cairo",
});

const tajawal = Tajawal({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
  variable: "--font-tajawal",
});

/**
 * Hebrew letters for /he pages: Hebrew subset only, not preloaded. The locale layout adds it
 * after the store font on /he only, and the browser downloads it only for Hebrew text.
 */
const heebo = Heebo({
  subsets: ["hebrew"],
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
  variable: "--font-heebo",
});

/** Class names for <html>: define the CSS variables (no font downloads by themselves). */
export const fontVariables = [plex.variable, cairo.variable, tajawal.variable, heebo.variable].join(" ");
