import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { NotFound as NotFoundSlot } from "@/custom/NotFound";

/** <title>: "404 | <store name>" (the locale layout's title template). Next adds noindex. */
export const metadata: Metadata = { title: "404" };

/**
 * Store 404: unknown URLs and notFound() from store pages (product, category…).
 * It lives in the (store) group, so it renders inside the store layout —
 * header, announcement bar, footer and cart work as on any page.
 */
export default async function StoreNotFound() {
  return <NotFoundSlot locale={await getLocale()} />;
}
