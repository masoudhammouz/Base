/**
 * Sleeve length («الكم» / "Sleeve") — a normal variant attribute with the code
 * `sleeve`. Its FIRST value (lowest sort order) is short sleeve, the default:
 * a product or variant without a sleeve value counts as short sleeve
 * everywhere. Every other value is long sleeve.
 * Client-safe (no DB); server helpers are in sleeve-db.ts.
 */
export const SLEEVE_ATTR = "sleeve";

/** Is long sleeve selected? `attributes` = the product page's (values sorted, short first). */
export function isLongSleeveSelected(
  attributes: { code: string; values: { id: number }[] }[],
  selected: Record<string, { id: number } | undefined>,
): boolean {
  const a = attributes.find((x) => x.code === SLEEVE_ATTR);
  const s = selected[SLEEVE_ATTR];
  return !!a && !!s && a.values.length > 1 && s.id !== a.values[0].id;
}
