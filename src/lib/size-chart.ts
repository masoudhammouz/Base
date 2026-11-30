import { z } from "zod";
import type { SizeChart } from "@/db/schema";

/** Validates a size chart posted from the admin editor (categories and products). */
export const SizeChartSchema = z.object({
  columns: z.array(z.object({ key: z.string().min(1).max(40), labelAr: z.string().max(60), labelEn: z.string().max(60) })).max(10),
  rows: z
    .array(
      z.object({
        size: z.string().min(1).max(20),
        values: z.record(z.string(), z.number().nullable()),
        heightMin: z.number().nullable().optional(),
        heightMax: z.number().nullable().optional(),
        weightMin: z.number().nullable().optional(),
        weightMax: z.number().nullable().optional(),
        age: z.string().max(20).nullable().optional(),
      }),
    )
    .max(30),
  noteAr: z.string().max(300).nullable().optional(),
  noteEn: z.string().max(300).nullable().optional(),
});

/** JSON from the editor → a chart, or null when empty. Throws on invalid input. */
export function parseSizeChart(json: string): SizeChart | null {
  if (!json) return null;
  const parsed = SizeChartSchema.safeParse(JSON.parse(json));
  if (!parsed.success) throw new Error("invalid size chart");
  return parsed.data.rows.length ? parsed.data : null;
}
