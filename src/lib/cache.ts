import "server-only";
import { revalidateTag } from "next/cache";

/** Cache tags used by storefront queries. */
export const TAGS = {
  settings: "settings",
  catalog: "catalog", // categories, products, variants, stock
  content: "content", // banners, pages
  zones: "zones",
  sales: "sales", // automatic discounts (short-lived list, see lib/sales.ts)
} as const;

/** Call after a write so the storefront shows fresh data on the very next request. */
export function invalidate(...tags: (keyof typeof TAGS)[]) {
  for (const t of tags) {
    try {
      revalidateTag(TAGS[t], { expire: 0 });
    } catch {
      // Outside a request (e.g. scripts) — nothing cached to clear.
    }
  }
}
