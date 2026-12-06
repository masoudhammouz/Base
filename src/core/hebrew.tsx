"use client";

import { registerHebrew } from "@/lib/t";

/**
 * Rendered by the locale layout on /he pages only: gives tr() in the browser
 * the Hebrew dictionary before any client component below it renders.
 * Arabic/English pages never render it, so they never download the dictionary.
 */
export function HebrewDictionary({ dict }: { dict: Record<string, string> }) {
  registerHebrew(dict);
  return null;
}
