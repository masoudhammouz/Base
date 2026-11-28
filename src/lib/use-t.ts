"use client";

import { useLocale } from "next-intl";
import { tr } from "./t";

export function useT() {
  return tr(useLocale());
}
