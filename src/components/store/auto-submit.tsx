"use client";

import type { ReactNode } from "react";

/** Submits the surrounding form when a select inside it changes. */
export function AutoSubmit({ children }: { children: ReactNode }) {
  return (
    <span
      onChange={(e) => {
        const form = (e.target as HTMLElement).closest("form");
        form?.requestSubmit();
      }}
    >
      {children}
    </span>
  );
}
