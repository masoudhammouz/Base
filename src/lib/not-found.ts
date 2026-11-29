import type { Metadata } from "next";

/**
 * Metadata for a page that is about to call notFound(). Return it from the
 * page's generateMetadata too: the route's own metadata replaces the
 * not-found boundary's after load, so without it the tab would show only the
 * store name. Title becomes "404 | <store name>" via the layout template.
 */
export const NOT_FOUND_METADATA: Metadata = { title: "404", robots: { index: false, follow: false } };
