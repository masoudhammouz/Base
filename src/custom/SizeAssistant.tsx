"use client";

/**
 * STORE SLOT — the size assistant + size chart sheet on the product page.
 * This file belongs to the store copy: replace the body to restyle. The
 * template ships it once and never changes it (git pull keeps your version).
 * Props: `SizeAssistantProps` in src/core/custom-types.ts. Core computes the
 * advice and saves the profile; only render and call the callbacks.
 */
import type { SizeAssistantProps } from "@/core/custom-types";
import { DefaultSizeAssistant } from "@/core/defaults/size-assistant";

export function SizeAssistant(props: SizeAssistantProps) {
  return <DefaultSizeAssistant {...props} />;
}
