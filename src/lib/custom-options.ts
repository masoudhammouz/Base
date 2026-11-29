/**
 * Store-defined on/off options (declared in src/custom/options.ts, saved in
 * settings.customOptions). Shared by the server and the admin form.
 */
import { customOptions } from "@/custom/options";
import type { CustomOption } from "@/core/custom-types";

export { customOptions };

/** Known keys only, booleans only; missing keys take the option's default. */
export function normalizeCustomOptions(input: unknown, options: CustomOption[] = customOptions): Record<string, boolean> {
  const src = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  return Object.fromEntries(options.map((o) => [o.key, typeof src[o.key] === "boolean" ? (src[o.key] as boolean) : o.default]));
}

/** The current value of one option (its default when never saved or unknown). */
export function customOption(settings: { customOptions?: Record<string, boolean> | null }, key: string): boolean {
  const saved = settings.customOptions?.[key];
  if (typeof saved === "boolean") return saved;
  return customOptions.find((o) => o.key === key)?.default ?? false;
}
