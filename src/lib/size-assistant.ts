import type { SizeChart } from "@/db/schema";

export type Fit = "tight" | "regular" | "loose";

function dist(v: number, min?: number | null, max?: number | null) {
  if (min != null && v < min) return min - v;
  if (max != null && v > max) return v - max;
  return 0;
}

/**
 * Recommend a size from height (cm), weight (kg) and preferred fit.
 * Uses the height/weight ranges of the category size chart.
 */
export function recommendSize(chart: SizeChart | null, height: number, weight: number, fit: Fit): { size: string; exact: boolean } | null {
  const rows = (chart?.rows ?? []).filter(
    (r) => r.heightMin != null || r.heightMax != null || r.weightMin != null || r.weightMax != null,
  );
  if (!rows.length || !(height > 0) || !(weight > 0)) return null;

  let best = 0;
  let bestScore = Infinity;
  rows.forEach((r, i) => {
    // Weight matters more for fit than height.
    const score = dist(height, r.heightMin, r.heightMax) / 5 + (dist(weight, r.weightMin, r.weightMax) / 4) * 1.5;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  const idx = Math.min(rows.length - 1, Math.max(0, best + (fit === "tight" ? -1 : fit === "loose" ? 1 : 0)));
  return { size: rows[idx].size, exact: bestScore === 0 };
}
