import { notFound } from "next/navigation";
import { NOT_FOUND_METADATA } from "@/lib/not-found";

export const metadata = NOT_FOUND_METADATA;

/**
 * Any unknown URL under a locale (e.g. /ar/whatever) → the store's 404
 * ((store)/not-found.tsx → the NotFound slot, inside the store header/footer).
 * Without this, Next shows its own unstyled default 404 for unmatched paths.
 */
export default function CatchAllNotFound() {
  notFound();
}
