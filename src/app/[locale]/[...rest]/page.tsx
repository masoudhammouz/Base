import { notFound } from "next/navigation";

/**
 * Any unknown URL under a locale (e.g. /ar/whatever) → the locale's
 * not-found page (src/app/[locale]/not-found.tsx → the NotFound store slot).
 * Without this, Next shows its own unstyled default 404 for unmatched paths.
 */
export default function CatchAllNotFound() {
  notFound();
}
