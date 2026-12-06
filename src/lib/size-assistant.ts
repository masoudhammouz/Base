/**
 * Size assistant: height (cm) + weight (kg) + preferred fit → size.
 * Pure (no DB, no React): used by the product page, the store slots and tests.
 *
 * Chart format: SizeChart (src/db/schema.ts). Rows are in size order (small →
 * large). A row's heightMin/Max and weightMin/Max are the body ranges it fits;
 * a chart without any weight range is height-only (kids). Lookup of the chart
 * itself (product → category → parent) is in lib/catalog.ts.
 *
 * Rules
 * - The best row is the one whose ranges are closest (inside a range = 0);
 *   weight counts more than height. Ties go to the larger size.
 * - "Between two sizes": the person fits both neighbours (overlapping ranges),
 *   or sits on the edge between them. Then fit decides: tight → the smaller,
 *   loose → the larger, regular → the closer (larger on a tie).
 * - Fit inside one size: tight and regular keep it (a chart size already fits;
 *   going smaller would be too small), loose goes one size up.
 * - The alternative is the next size for the other fit: one up («إذا بتحبها
 *   أوسع خذ XL»), or one down when the result is already the loose/last one.
 * - Out of range: more than OUT_OF_RANGE cm/kg outside the whole chart.
 * - Product sizes: if the result isn't offered by this product, the nearest
 *   offered size is suggested instead (larger on a tie). Stock is reported for
 *   the current selection (e.g. the chosen player).
 */
import type { SizeChart } from "@/db/schema";

export type Fit = "tight" | "regular" | "loose";
export type SizeProfile = { height: number | null; weight: number | null; fit: Fit };
type Row = SizeChart["rows"][number];

/** How far outside the chart (cm or kg) still counts as "nearest size". */
export const OUT_OF_RANGE = 5;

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

export const chartHasHeights = (chart: SizeChart | null | undefined) =>
  (chart?.rows ?? []).some((r) => r.heightMin != null || r.heightMax != null);
export const chartHasWeights = (chart: SizeChart | null | undefined) =>
  (chart?.rows ?? []).some((r) => r.weightMin != null || r.weightMax != null);
/** The assistant can run on this chart (it has body ranges). */
export const chartHasRanges = (chart: SizeChart | null | undefined) => chartHasHeights(chart) || chartHasWeights(chart);

const norm = (s: string) => s.trim().toUpperCase().replace(/^2XL$/, "XXL").replace(/^XXXL$/, "3XL");
export const sameSize = (a: string, b: string) => norm(a) === norm(b);

export type SizeAdvice =
  | { status: "need-input"; needs: ("height" | "weight")[] }
  | { status: "out-of-range"; direction: "below" | "above" }
  | {
      status: "ok";
      /** The size to pick (already moved to an offered size when needed). */
      size: string;
      /** What the chart says before checking the product's sizes. */
      chartSize: string;
      /** The chart size isn't offered by this product; `size` is the nearest offered one. */
      notOffered: boolean;
      /** The person is between these two sizes (smaller, larger), else null. */
      between: [string, string] | null;
      /** The next size for the other fit preference, if the product has it. */
      alternative: { size: string; direction: "looser" | "tighter"; inStock: boolean } | null;
      /** `size` has stock for the current selection (true when stock is unknown). */
      inStock: boolean;
    };

/**
 * @param offered sizes this product has (any stock), in any order; empty = all chart sizes.
 * @param inStock sizes purchasable with the current selection; null = unknown (all in stock).
 */
export function adviseSize(
  chart: SizeChart | null | undefined,
  input: { height?: number | null; weight?: number | null; fit?: Fit | null },
  offered: string[] = [],
  inStock: string[] | null = null,
): SizeAdvice | null {
  const rows = (chart?.rows ?? []).filter((r) => r.size?.trim() && (r.heightMin != null || r.heightMax != null || r.weightMin != null || r.weightMax != null));
  if (!rows.length) return null;
  const useH = chartHasHeights(chart);
  const useW = chartHasWeights(chart);
  const h = Number(input.height);
  const w = Number(input.weight);
  const fit: Fit = input.fit ?? "regular";
  const needs = [...(useH && !(h > 0) ? (["height"] as const) : []), ...(useW && !(w > 0) ? (["weight"] as const) : [])];
  if (needs.length) return { status: "need-input", needs };

  // Out of range: beyond the whole chart by more than OUT_OF_RANGE.
  const lo = (k: "heightMin" | "weightMin") => Math.min(...rows.map((r) => r[k] ?? Infinity));
  const hi = (k: "heightMax" | "weightMax") => Math.max(...rows.map((r) => r[k] ?? -Infinity));
  if ((useH && h < lo("heightMin") - OUT_OF_RANGE) || (useW && w < lo("weightMin") - OUT_OF_RANGE)) return { status: "out-of-range", direction: "below" };
  if ((useH && h > hi("heightMax") + OUT_OF_RANGE) || (useW && w > hi("weightMax") + OUT_OF_RANGE)) return { status: "out-of-range", direction: "above" };

  // Weight matters more for fit than height.
  const score = (r: Row, d: typeof dist) => (useH ? d(h, r.heightMin, r.heightMax) / 5 : 0) + (useW ? (d(w, r.weightMin, r.weightMax) / 4) * 1.5 : 0);
  const s = rows.map((r) => score(r, dist));
  const c = rows.map((r) => score(r, centreDist));
  let best = 0;
  rows.forEach((_, i) => {
    // `<=`: ties go to the larger (later) size.
    if (s[i] < s[best] || (s[i] === s[best] && c[i] <= c[best])) best = i;
  });

  // Between: a neighbour fits as well (overlap / shared edge), or almost as well when outside every range.
  let between: [number, number] | null = null;
  let betweenScore = Infinity;
  for (const n of [best - 1, best + 1]) {
    if (n < 0 || n >= rows.length) continue;
    const close = s[best] === 0 ? s[n] === 0 : s[n] - s[best] <= 0.6;
    if (close && s[n] < betweenScore) {
      between = n < best ? [n, best] : [best, n];
      betweenScore = s[n];
    }
  }

  let idx = best;
  if (between) idx = fit === "tight" ? between[0] : fit === "loose" ? between[1] : c[between[0]] < c[between[1]] ? between[0] : between[1];
  else if (fit === "loose") idx = Math.min(rows.length - 1, best + 1);

  // Only sizes this product has.
  const offeredSet = offered.length ? offered : rows.map((r) => r.size);
  const has = (i: number) => offeredSet.some((o) => sameSize(o, rows[i].size));
  const chartSize = rows[idx].size;
  let pick = idx;
  if (!has(idx)) {
    let found = -1;
    for (let d = 1; d < rows.length && found < 0; d++) {
      if (idx + d < rows.length && has(idx + d)) found = idx + d; // larger first on a tie
      else if (idx - d >= 0 && has(idx - d)) found = idx - d;
    }
    if (found < 0) return { status: "out-of-range", direction: idx === 0 ? "below" : "above" };
    pick = found;
  }
  const stocked = (size: string) => inStock == null || inStock.some((x) => sameSize(x, size));

  // Alternative: one up (looser), or one down when already loose / at the top.
  let alternative: Extract<SizeAdvice, { status: "ok" }>["alternative"] = null;
  const up = pick + 1 < rows.length && has(pick + 1) ? pick + 1 : -1;
  const down = pick - 1 >= 0 && has(pick - 1) ? pick - 1 : -1;
  const alt = fit === "loose" || up < 0 ? down : up;
  if (alt >= 0) alternative = { size: rows[alt].size, direction: alt > pick ? "looser" : "tighter", inStock: stocked(rows[alt].size) };

  return {
    status: "ok",
    size: rows[pick].size,
    chartSize,
    notOffered: pick !== idx,
    between: between ? [rows[between[0]].size, rows[between[1]].size] : null,
    alternative,
    inStock: stocked(rows[pick].size),
  };
}

/** Kept for older callers: just the size. */
export function recommendSize(chart: SizeChart | null, height: number | null | undefined, weight: number | null | undefined, fit: Fit) {
  const a = adviseSize(chart, { height, weight, fit });
  return a?.status === "ok" ? { size: a.size, exact: !a.between } : null;
}

type T = (ar: string, en: string, he?: string) => string;

/** The sentences under the size badge (same wording in every store; slots may use their own). */
export function adviceText(a: SizeAdvice, t: T): { headline: string; lines: string[] } {
  if (a.status === "need-input") {
    const both = a.needs.length === 2;
    return {
      headline: both ? t("دخّل طولك ووزنك", "Enter your height and weight") : a.needs[0] === "height" ? t("دخّل طولك", "Enter your height") : t("دخّل وزنك", "Enter your weight"),
      lines: [],
    };
  }
  if (a.status === "out-of-range") {
    return {
      headline: a.direction === "below" ? t("قياساتك أصغر من جدول هالمنتج", "Your measurements are below this product's chart") : t("قياساتك أكبر من جدول هالمنتج", "Your measurements are above this product's chart"),
      lines: [t("ما بدنا نخمّن — راسلنا على واتساب ومنساعدك تختار صح.", "We'd rather not guess — message us on WhatsApp and we'll help you choose.")],
    };
  }
  const lines: string[] = [];
  if (a.notOffered) lines.push(t(`حسب الجدول مقاسك ${a.chartSize}، بس هالمنتج ما إله هالمقاس — الأقرب ${a.size}.`, `The chart says ${a.chartSize}, but this product doesn't come in it — the nearest is ${a.size}.`, `לפי הטבלה ${a.chartSize}, אבל המוצר הזה לא מגיע במידה הזו — הכי קרובה היא ${a.size}.`));
  if (a.between) lines.push(t(`إنت بين ${a.between[0]} و ${a.between[1]}.`, `You're between ${a.between[0]} and ${a.between[1]}.`, `אתם בין ${a.between[0]} ל־${a.between[1]}.`));
  if (a.alternative) {
    lines.push(
      a.alternative.direction === "looser"
        ? t(`إذا بتحبها أوسع خذ ${a.alternative.size}`, `For a looser fit, take ${a.alternative.size}`, `לגזרה רפויה יותר, קחו ${a.alternative.size}`)
        : t(`إذا بتحبها أضيق خذ ${a.alternative.size}`, `For a closer fit, take ${a.alternative.size}`, `לגזרה צמודה יותר, קחו ${a.alternative.size}`),
    );
  }
  if (!a.inStock) {
    lines.push(
      a.alternative?.inStock
        ? t(`${a.size} خلصان بهالاختيار — ${a.alternative.size} متوفر.`, `${a.size} is sold out for this choice — ${a.alternative.size} is in stock.`, `${a.size} אזלה בבחירה הזו — ${a.alternative.size} במלאי.`)
        : t(`${a.size} خلصان حالياً بهالاختيار.`, `${a.size} is sold out for this choice right now.`, `${a.size} אזלה כרגע בבחירה הזו.`),
    );
  }
  return { headline: t(`مقاسك ${a.size}`, `Your size: ${a.size}`, `המידה שלכם: ${a.size}`), lines };
}

/* ───────────── Saved profile (browser only, no account) ───────────── */

export const PROFILE_KEY = "size_profile_v1";

export function loadProfile(): SizeProfile | null {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "null") as SizeProfile | null;
    if (!p || typeof p !== "object") return null;
    const num = (v: unknown) => (typeof v === "number" && v > 0 && v < 400 ? v : null);
    const fit: Fit = p.fit === "tight" || p.fit === "loose" ? p.fit : "regular";
    const out = { height: num(p.height), weight: num(p.weight), fit };
    return out.height || out.weight ? out : null;
  } catch {
    return null;
  }
}

export function saveProfile(p: SizeProfile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* private mode: the answer just isn't remembered */
  }
}
