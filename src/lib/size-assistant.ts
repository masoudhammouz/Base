import type { SizeChart } from "@/db/schema";

export type Fit = "tight" | "regular" | "loose";
type Row = SizeChart["rows"][number];

/** Distance from v to [min, max]; 0 inside the range or when the range is missing. */
function dist(v: number, min?: number | null, max?: number | null) {
  if (min != null && v < min) return min - v;
  if (max != null && v > max) return v - max;
  return 0;
}

/** Distance from v to the centre of [min, max] (or to the one bound given); 0 when no range. */
function centreDist(v: number, min?: number | null, max?: number | null) {
  if (min == null && max == null) return 0;
  const c = min != null && max != null ? (min + max) / 2 : (min ?? max)!;
  return Math.abs(v - c);
}

export const chartHasHeights = (chart: SizeChart | null) =>
  (chart?.rows ?? []).some((r) => r.heightMin != null || r.heightMax != null);
export const chartHasWeights = (chart: SizeChart | null) =>
  (chart?.rows ?? []).some((r) => r.weightMin != null || r.weightMax != null);

/**
 * Recommend a size from height (cm), weight (kg) and preferred fit, using the
 * height/weight ranges of the category size chart.
 * - Height is only required when the chart has height ranges (same for weight).
 * - A row without a height range ignores height (distance 0).
 * - When ranges overlap (e.g. 80–93 and 90–120), the row whose range centre is
 *   closest wins. Then the fit shifts one size: tight −1, loose +1.
 */
export function recommendSize(
  chart: SizeChart | null,
  height: number | null | undefined,
  weight: number | null | undefined,
  fit: Fit,
): { size: string; exact: boolean } | null {
  const rows = (chart?.rows ?? []).filter(
    (r) => r.heightMin != null || r.heightMax != null || r.weightMin != null || r.weightMax != null,
  );
  if (!rows.length) return null;
  const useHeight = chartHasHeights(chart);
  const useWeight = chartHasWeights(chart);
  const h = Number(height);
  const w = Number(weight);
  if (useHeight && !(h > 0)) return null;
  if (useWeight && !(w > 0)) return null;

  // Weight matters more for fit than height.
  const score = (r: Row, d: typeof dist) =>
    (useHeight ? d(h, r.heightMin, r.heightMax) / 5 : 0) + (useWeight ? (d(w, r.weightMin, r.weightMax) / 4) * 1.5 : 0);

  let best = 0;
  let bestScore = Infinity;
  let bestCentre = Infinity;
  rows.forEach((r, i) => {
    const s = score(r, dist);
    const c = score(r, centreDist);
    if (s < bestScore || (s === bestScore && c < bestCentre)) {
      bestScore = s;
      bestCentre = c;
      best = i;
    }
  });
  const idx = Math.min(rows.length - 1, Math.max(0, best + (fit === "tight" ? -1 : fit === "loose" ? 1 : 0)));
  return { size: rows[idx].size, exact: bestScore === 0 };
}
