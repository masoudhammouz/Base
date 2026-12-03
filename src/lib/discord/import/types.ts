/** Supplier-file import draft (stored as jsonb in import_batches). Plain types, no imports. */

export type ImportItem = {
  /** Name as written in the file. */
  sourceName: string;
  nameEn: string;
  nameAr: string;
  /** ImportConfig version key, or null (unknown / not used). */
  version: string | null;
  /** ImportConfig season key, or null. */
  season: string | null;
  /** Raw size text from the file → pieces. */
  sizes: { size: string; qty: number }[];
  cost: number | null;
  price: number | null;
  priceFrom: "file" | "default" | "manual" | null;
  /** Where it came from in the file (sheet / rows), for the preview. */
  rows?: string;
  /** Left out by an answer ("skip this product"). */
  skip?: boolean;
  /** Answer to "is this the same as …?": restock that product. */
  linkProductId?: number;
  /** Answer: no, it's a new product (stop asking). */
  forceNew?: boolean;
};

/** What to do with a size from the file that isn't one of the store's sizes. */
export type SizeAnswer = { to: "value"; valueId: number } | { to: "new" } | { to: "skip" };

export type ImportColumn = { column: string; sample: string; guess: string; resolved?: "ignored" | "explained" };

export type ImportDraft = {
  items: ImportItem[];
  /** Key: normalized size text (sizeKey()). */
  sizeMap: Record<string, SizeAnswer>;
  columns: ImportColumn[];
  /** AI remarks shown in the preview. */
  notes: string[];
  /** Explanations / corrections already given (sent again when re-reading). */
  instructions: string[];
};

export type ImportResult = {
  created: { productId: number; name: string }[];
  restocked: { productId: number; name: string }[];
  /** Stock movements made by the import (undo reverses exactly these). */
  movements: { id: number; variantId: number; qty: number }[];
  newSizeValueIds: number[];
  pieces: number;
};
