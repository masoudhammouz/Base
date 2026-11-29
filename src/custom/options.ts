/**
 * STORE HOOK — on/off options for this store's own components.
 * Each one shows as a checkbox in admin → Settings → Look & colors, and slots
 * read it with `customOption(settings, "key")` from "@/lib/custom-options".
 * Example: { key: "pitch-layout", label: ["تشكيلة الملعب", "Pitch layout"], default: false }
 * This file belongs to the store copy; the template ships it once, empty.
 */
import type { CustomOption } from "@/core/custom-types";

export const customOptions: CustomOption[] = [];
