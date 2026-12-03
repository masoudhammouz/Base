/**
 * Supplier-file import (Discord /import): what a store sells, so the AI can read
 * supplier files and the bot knows what to ask. A store picks (or writes) its
 * config in src/custom/import-config.ts.
 *
 * - versions: kinds of the same product with their own default sale price
 *   (e.g. player / fan jersey). Empty → products have no version.
 * - seasons: e.g. "25/26". Empty → products have no season.
 * A product is the same product when name + version + season match.
 */

export type ImportVersion = {
  /** Stored id; keep it stable once used. */
  key: string;
  ar: string;
  en: string;
  /** Suggested sale price when the file has none (you can change it before adding). null → asked. */
  price: number | null;
  /** Other ways suppliers write it (any language, case-insensitive). */
  aliases?: string[];
};

export type ImportSeason = { key: string; ar: string; en: string; aliases?: string[] };

export type ImportConfig = {
  /** A few words on what the store sells (helps the AI read files), e.g. "football jerseys". */
  productHint: string;
  versions: ImportVersion[];
  seasons: ImportSeason[];
  /** Suggested sale price for products without a version price. null → asked. */
  defaultPrice: number | null;
};

/** Base: general clothing. No versions or seasons; the price comes from the file or is asked. */
export const GENERAL_CLOTHING_IMPORT: ImportConfig = {
  productHint: "clothing (t-shirts, shirts, trousers, jackets …)",
  versions: [],
  seasons: [],
  defaultPrice: null,
};

/** Football jersey stores. Prices in the store currency (ILS). */
export const FOOTBALL_JERSEYS_IMPORT: ImportConfig = {
  productHint: "football (soccer) jerseys and kits of clubs and national teams",
  versions: [
    { key: "player", ar: "نسخة اللاعب", en: "Player version", price: 120, aliases: ["player", "player version", "pv", "authentic", "match", "لاعب", "نسخة لاعب"] },
    { key: "fan", ar: "نسخة المشجع", en: "Fan version", price: 100, aliases: ["fan", "fan version", "replica", "stadium", "مشجع", "نسخة مشجع", "جمهور"] },
    {
      key: "economy_player",
      ar: "نسخة لاعب اقتصادية",
      en: "Economy player version",
      price: 80,
      aliases: ["economy player", "player economy", "eco player", "budget player", "thai player", "لاعب اقتصادي", "اقتصادي"],
    },
    { key: "kids", ar: "أطفال", en: "Kids", price: 80, aliases: ["kids", "kid", "children", "child", "youth", "junior", "أطفال", "اطفال", "ولادي"] },
  ],
  seasons: [
    { key: "24/25", ar: "24/25", en: "24/25", aliases: ["2024/25", "2024-25", "2024/2025", "24-25"] },
    { key: "25/26", ar: "25/26", en: "25/26", aliases: ["2025/26", "2025-26", "2025/2026", "25-26"] },
    { key: "26/27", ar: "26/27", en: "26/27", aliases: ["2026/27", "2026-27", "2026/2027", "26-27"] },
    { key: "wc2026", ar: "كأس العالم 2026", en: "World Cup 2026", aliases: ["world cup 2026", "wc 2026", "wc2026", "wc26", "2026 world cup", "مونديال 2026", "كاس العالم 2026"] },
  ],
  defaultPrice: null,
};
