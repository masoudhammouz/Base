import "server-only";
import * as XLSX from "xlsx";

/**
 * Supplier file → plain text table for the AI. Safety:
 * - only downloaded from Discord's own CDN (https, exact host list, no redirects)
 * - max 5 MB (checked before and while downloading), .xlsx or .csv only
 * - read with SheetJS for VALUES only: formulas are never calculated (the value
 *   saved in the file is used), macros/VBA are never read, styles/HTML ignored
 * - capped rows / sheets / cell length, so a "zip bomb" can't blow up memory
 */

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
const MAX_ROWS_PER_SHEET = 2000;
const MAX_SHEETS = 5;
const MAX_CELL = 200;
/** Text sent to the AI (≈ 40k tokens). Bigger files must be split, never cut silently. */
export const MAX_TEXT = 120_000;

export class ImportFileError extends Error {
  constructor(public code: "type" | "size" | "host" | "download" | "read" | "empty" | "too_big") {
    super(code);
  }
}

export type FileKind = "xlsx" | "csv";

export function fileKind(name: string): FileKind | null {
  const m = /\.(xlsx|csv)$/i.exec(name.trim());
  return m ? (m[1].toLowerCase() as FileKind) : null;
}

export async function downloadDiscordAttachment(att: { url: string; size: number; filename: string }): Promise<{ kind: FileKind; bytes: Buffer }> {
  const kind = fileKind(att.filename);
  if (!kind) throw new ImportFileError("type");
  if (!(att.size > 0) || att.size > MAX_FILE_BYTES) throw new ImportFileError("size");
  let url: URL;
  try {
    url = new URL(att.url);
  } catch {
    throw new ImportFileError("host");
  }
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname) || url.port || url.username || url.password) throw new ImportFileError("host");

  let res: Response;
  try {
    res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000), cache: "no-store" });
  } catch {
    throw new ImportFileError("download");
  }
  if (!res.ok || !res.body) throw new ImportFileError("download");
  if (Number(res.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) throw new ImportFileError("size");

  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_FILE_BYTES) {
      await reader.cancel().catch(() => {});
      throw new ImportFileError("size");
    }
    chunks.push(value);
  }
  return { kind, bytes: Buffer.concat(chunks) };
}

/** One CSV field (quotes only when needed). */
function csvField(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/**
 * Values of every sheet as CSV-like text: "### Sheet: <name>" then rows.
 * Empty rows/columns at the end are dropped; every cell is plain text.
 */
export function fileToText(kind: FileKind, bytes: Buffer): { text: string; rows: number } {
  // .xlsx is a zip (bytes 50 4B 03 04); refuse anything else under that name (old .xls, HTML, …),
  // so SheetJS only ever parses the two formats we allow.
  if (kind === "xlsx" && !(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) throw new ImportFileError("read");
  let wb: XLSX.WorkBook;
  const common = { dense: true, sheetRows: MAX_ROWS_PER_SHEET + 1, cellFormula: false, cellHTML: false, cellStyles: false, cellDates: false, bookVBA: false, bookDeps: false, bookProps: false, bookFiles: false } as const;
  try {
    wb =
      kind === "csv"
        ? // raw: keep every value as written ("25/26" must not become a date).
          XLSX.read(bytes.toString("utf8").replace(/^\uFEFF/, ""), { ...common, type: "string", raw: true })
        : XLSX.read(bytes, { ...common, type: "buffer" });
  } catch {
    throw new ImportFileError("read");
  }

  const parts: string[] = [];
  let rows = 0;
  for (const name of wb.SheetNames.slice(0, MAX_SHEETS)) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    // raw:false → the text as shown in Excel (cached values; formulas are not evaluated).
    const table = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: "", blankrows: false });
    const lines: string[] = [];
    for (const row of table.slice(0, MAX_ROWS_PER_SHEET)) {
      const cells = (Array.isArray(row) ? row : []).map((c) => String(c ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_CELL));
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (!cells.length) continue;
      lines.push(cells.map(csvField).join(","));
    }
    if (!lines.length) continue;
    rows += lines.length;
    parts.push(`### Sheet: ${name.slice(0, 60)}\n${lines.join("\n")}`);
  }
  const text = parts.join("\n\n");
  if (!text.trim()) throw new ImportFileError("empty");
  if (text.length > MAX_TEXT) throw new ImportFileError("too_big");
  return { text, rows };
}
