/**
 * STORE HOOK — supplier-file import (Discord /import): versions, seasons and
 * suggested sale prices. See src/core/import-presets.ts for the fields.
 *
 * - Football jersey store: FOOTBALL_JERSEYS_IMPORT (player 120, fan 100,
 *   economy player 80, kids 80; seasons 24/25, 25/26, 26/27, World Cup 2026).
 * - General clothing store: GENERAL_CLOTHING_IMPORT (no versions/seasons).
 * - Or write your own object of type ImportConfig.
 *
 * This file belongs to the store copy.
 */
import { FOOTBALL_JERSEYS_IMPORT, type ImportConfig } from "@/core/import-presets";

export const importConfig: ImportConfig = FOOTBALL_JERSEYS_IMPORT;
