import "server-only";
import { getLocale } from "next-intl/server";
import { tr } from "./t";

export async function getT() {
  const locale = await getLocale();
  return { t: tr(locale), locale };
}
