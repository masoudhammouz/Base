import "server-only";
import http from "node:http";
import https from "node:https";

/**
 * Bosta (Olivery) delivery API client — optional.
 *
 * Disabled unless BOSTA_URL, BOSTA_LOGIN, BOSTA_PASSWORD and BOSTA_DB are all
 * set in the environment. Credentials stay on the server: they are added to
 * every request here and never returned, logged or sent to the browser.
 *
 * Every request: Content-Type: application/json, body
 *   {"jsonrpc":"2.0","params":{"login","password","db", ...fields}}
 * Olivery's response shapes are inconsistent (code/Success vs status/response,
 * ID vs id, bare arrays), so each method reads its own shape. A call fails on:
 * HTTP error, a JSON-RPC "error" key, Success=false, or code/status ≠ 200.
 */

type Config = { url: string; login: string; password: string; db: string };

function config(): Config | null {
  const url = process.env.BOSTA_URL?.trim();
  const login = process.env.BOSTA_LOGIN?.trim();
  const password = process.env.BOSTA_PASSWORD;
  const db = process.env.BOSTA_DB?.trim();
  if (!url || !login || !password || !db) return null;
  return { url: url.replace(/\/+$/, ""), login, password, db };
}

/** True only when all four BOSTA_* env vars are set. Everything Bosta checks this first. */
export function bostaEnabled(): boolean {
  return config() !== null;
}

export class BostaError extends Error {
  constructor(
    message: string,
    /** The parsed response (or null when there was none). */
    public raw: unknown = null,
    /** No answer at all (timeout / network): Bosta may still have done it. */
    public noAnswer = false,
  ) {
    super(message);
    this.name = "BostaError";
  }
}

/** Kept below the admin form's 15 s wait. */
const TIMEOUT_MS = 12_000;

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

/** For logs only: «محمد أحمد» → «محمد», 0599254830 → 059****830. */
export function maskName(v: unknown) {
  return String(v ?? "").trim().split(/\s+/)[0] ?? "";
}
export function maskPhone(v: unknown) {
  const d = String(v ?? "");
  return d.length > 6 ? `${d.slice(0, 3)}****${d.slice(-3)}` : "****";
}

/** Request fields with the customer's name and phone masked (also inside edit_order's vals). */
function maskForLog(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(maskForLog);
  if (!isObj(v)) return v;
  return Object.fromEntries(
    Object.entries(v).map(([k, x]) => [k, k === "customer_name" ? maskName(x) : k === "customer_mobile" ? maskPhone(x) : maskForLog(x)]),
  );
}

/** Short, credential-free text for logs. */
function preview(v: unknown, max = 2000) {
  let s: string;
  try {
    s = JSON.stringify(v);
  } catch {
    s = String(v);
  }
  return s.length > max ? `${s.slice(0, max)}…(${s.length} chars)` : s;
}

/**
 * Raw HTTP with node:http(s), not fetch: Olivery documents get_order_status as
 * GET with a JSON body, which fetch refuses to send.
 */
function request(method: "GET" | "POST", url: string, body: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "http:" ? http : https;
    const req = lib.request(
      u,
      {
        method,
        headers: { "Content-Type": "application/json", Accept: "application/json", "Content-Length": Buffer.byteLength(body) },
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end(body);
  });
}

/** The business message of a result / error, if any. */
function messageOf(v: unknown): string | null {
  if (!isObj(v)) return null;
  // Odoo errors: the specific text is in data.message ("message" is the generic "Odoo Server Error").
  if (isObj(v.data) && typeof v.data.message === "string" && v.data.message) return v.data.message;
  for (const k of ["Message", "message"]) if (typeof v[k] === "string" && v[k]) return v[k] as string;
  return null;
}

/** Calls one endpoint and returns `result` after checking every failure signal. */
async function call(path: string, fields: Json = {}, method: "GET" | "POST" = "POST"): Promise<unknown> {
  const c = config();
  if (!c) throw new BostaError("Bosta is not configured");
  const url = `${c.url}${path}`;
  const body = JSON.stringify({ jsonrpc: "2.0", params: { login: c.login, password: c.password, db: c.db, ...fields } });
  console.info(`[bosta] → ${method} ${path} ${preview(maskForLog(fields))}`);

  let res: { status: number; text: string };
  try {
    res = await request(method, url, body);
  } catch (e) {
    console.error(`[bosta] ✗ ${path} no answer:`, (e as Error).message);
    throw new BostaError(`No answer from Bosta (${(e as Error).message})`, null, true);
  }
  let json: unknown = null;
  try {
    json = JSON.parse(res.text);
  } catch {
    /* not JSON */
  }
  console.info(`[bosta] ← ${path} HTTP ${res.status} ${json === null ? preview(res.text) : preview(maskForLog(json))}`);
  if (res.status < 200 || res.status >= 300) {
    throw new BostaError(messageOf(isObj(json) ? (json.error ?? json.result ?? json) : null) ?? `Bosta HTTP ${res.status}`, json);
  }
  if (!isObj(json)) throw new BostaError("Bosta returned an invalid response", res.text.slice(0, 500));
  if (json.error) throw new BostaError(messageOf(json.error) ?? "Bosta returned an error", json);

  const result = json.result;
  if (isObj(result)) {
    const failed =
      result.Success === false ||
      (result.code !== undefined && Number(result.code) !== 200) ||
      (result.status !== undefined && typeof result.status !== "string" && Number(result.status) !== 200);
    if (failed) throw new BostaError(messageOf(result) ?? "Bosta refused the request", json);
  }
  return result;
}

/* ───────────────────────── Endpoints ───────────────────────── */

export type BostaArea = { id: number; name: string; code: string | null; raw: unknown };
export type BostaSubArea = BostaArea & { areaId: number };

const str = (v: unknown) => (v === null || v === undefined || v === "" || v === false ? null : String(v));

/** /get_areas → {status:200, response:[{id,name,code}]} */
export async function getAreas(): Promise<BostaArea[]> {
  const r = await call("/get_areas");
  const list = isObj(r) && Array.isArray(r.response) ? r.response : Array.isArray(r) ? r : null;
  if (!list) throw new BostaError("Unexpected get_areas response", r);
  return list.filter(isObj).flatMap((a) => {
    const id = Number(a.id);
    return Number.isInteger(id) && id > 0 ? [{ id, name: String(a.name ?? id), code: str(a.code), raw: a }] : [];
  });
}

/** /get_sub_areas → a bare array [{id,name,code,area:{id,name,code}}] */
export async function getSubAreas(): Promise<BostaSubArea[]> {
  const r = await call("/get_sub_areas");
  const list = Array.isArray(r) ? r : isObj(r) && Array.isArray(r.response) ? r.response : null;
  if (!list) throw new BostaError("Unexpected get_sub_areas response", r);
  return list.filter(isObj).flatMap((s) => {
    const id = Number(s.id);
    const areaId = Number(isObj(s.area) ? s.area.id : s.area_id);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(areaId) || areaId <= 0) return [];
    return [{ id, areaId, name: String(s.name ?? id), code: str(s.code), raw: s }];
  });
}

export type CreateOrderInput = {
  customer_name: string;
  customer_mobile: string;
  customer_address: string;
  /** Bosta area id. */
  customer_area: number;
  /** Bosta sub-area id. */
  customer_sub_area: number;
  reference_id: string;
  cost: number;
  no_of_items: number;
  product_note: string;
};

/** /create_order → {code:200, Success:true, Message, ID, Sequences?:[…]} */
export async function createOrder(input: CreateOrderInput): Promise<{ id: string; sequence: string | null; raw: unknown }> {
  const r = await call("/create_order", input);
  const id = isObj(r) ? str(r.ID ?? r.id) : null;
  if (!isObj(r) || !id) throw new BostaError("Bosta did not return an order ID", r);
  const seqs = r.Sequences ?? r.sequences;
  const sequence = Array.isArray(seqs) ? str(seqs[0]) : str(r.Sequence ?? r.sequence);
  return { id, sequence, raw: r };
}

/** /get_order_status (documented as GET with a JSON body) → {status:200, response:{id,status}} */
export async function getOrderStatus(orderId: string): Promise<{ status: string; raw: unknown }> {
  const r = await call("/get_order_status", { order_id: orderId }, "GET");
  const resp = isObj(r) && isObj(r.response) ? r.response : null;
  const status = resp ? str(resp.status) : null;
  if (!status) throw new BostaError("Bosta did not return a status", r);
  return { status, raw: r };
}

/** /edit_order (order_id + vals) → {code:200, Success:true, Message, ID}. No UI uses it yet. */
export async function editOrder(orderId: string, vals: Json): Promise<{ raw: unknown }> {
  const r = await call("/edit_order", { order_id: orderId, vals });
  return { raw: r };
}
