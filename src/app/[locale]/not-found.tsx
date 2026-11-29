import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { NotFound as NotFoundSlot } from "@/custom/NotFound";

export const metadata: Metadata = { title: "404" };

/**
 * 404 outside the storefront (notFound() from admin pages). Store URLs use
 * (store)/not-found.tsx, which renders inside the store layout.
 */
export default async function NotFound() {
  return <NotFoundSlot locale={await getLocale()} />;
}
