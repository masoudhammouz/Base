import "server-only";
import { after } from "next/server";
import { and, asc, desc, eq, ilike, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { UserError } from "./action";
import { invalidate } from "./cache";
import { moveStock, OutOfStockError } from "./inventory";
import { notifyBackInStock } from "./back-in-stock";
import { variantLabels } from "./variants";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const S = schema.stocktakeSessions;
const M = schema.stockMovements;
const V = schema.productVariants;
const P = schema.products;
const C = schema.stocktakeProductChecks;

/** Biggest single change from the +/− buttons (taps are batched client side). */
export const MAX_TAP_DELTA = 50;
export const MAX_STOCK = 100000;

/** "2026-11-28" in the store's time zone. */
export function todayLocal() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron" }).format(new Date());
}

/* ───────────── Sessions ───────────── */

export async function getOpenSession() {
  return (await db.query.stocktakeSessions.findFirst({ where: eq(S.status, "open") })) ?? null;
}

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: unknown } | null;
  return Boolean(err) && (err!.code === "23505" || (err!.cause !== undefined && isUniqueViolation(err!.cause)));
}

export async function startSession(userId: string, name?: string | null) {
  const n = name?.trim() || `جرد ${todayLocal()}`;
  try {
    const [row] = await db.insert(S).values({ name: n.slice(0, 120), userId, status: "open" }).returning();
    return row;
  } catch (e) {
    // stocktake_one_open_idx: another session is already open.
    if (isUniqueViolation(e)) throw new UserError("في جرد مفتوح أصلاً / A stocktake is already open");
    throw e;
  }
}

export async function closeSession(id: number, note?: string | null) {
  const [row] = await db
    .update(S)
    .set({ status: "closed", closedAt: new Date(), note: note?.trim() || null })
    .where(and(eq(S.id, id), eq(S.status, "open")))
    .returning();
  if (!row) throw new UserError("الجرد مسكّر أصلاً / Session is not open");
  return row;
}

/** Locks the session row (shared) so it can't be closed mid-change. */
async function lockOpenSession(tx: Tx, sessionId: number) {
  const [s] = await tx.select().from(S).where(eq(S.id, sessionId)).for("share");
  if (!s || s.status !== "open") throw new UserError("الجرد مسكّر / This stocktake is closed");
  return s;
}

async function variantDiff(tx: Tx | typeof db, sessionId: number, variantId: number) {
  const [r] = await tx
    .select({ d: sql<number>`coalesce(sum(${M.quantity}), 0)::int` })
    .from(M)
    .where(and(eq(M.stocktakeSessionId, sessionId), eq(M.variantId, variantId)));
  return r?.d ?? 0;
}

export type StockResult = { variantId: number; stock: number; diff: number };

function outOfStockMessage(e: OutOfStockError) {
  return `ما بتنزل تحت الصفر — الموجود ${e.available} / Can't go below zero — only ${e.available} in stock`;
}

function afterChange(variantId: number, before: number, after_: number) {
  invalidate("catalog");
  if (before === 0 && after_ > 0) {
    try {
      after(() => notifyBackInStock([variantId]));
    } catch {
      void notifyBackInStock([variantId]); // outside a request (scripts)
    }
  }
}

/** +/− from the counting screen. */
export async function changeStock(userId: string, sessionId: number, variantId: number, delta: number): Promise<StockResult> {
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_TAP_DELTA) throw new UserError("Invalid change");
  try {
    const res = await db.transaction(async (tx) => {
      const s = await lockOpenSession(tx, sessionId);
      const stock = await moveStock(tx, { variantId, delta, type: "adjustment", note: `جرد: ${s.name}`, userId, stocktakeSessionId: s.id });
      return { variantId, stock, diff: await variantDiff(tx, s.id, variantId) };
    });
    afterChange(variantId, res.stock - delta, res.stock);
    return res;
  } catch (e) {
    if (e instanceof OutOfStockError) throw new UserError(outOfStockMessage(e));
    throw e;
  }
}

/** Typed exact count: computes the delta from the real current stock. */
export async function setStock(userId: string, sessionId: number, variantId: number, exact: number): Promise<StockResult> {
  if (!Number.isInteger(exact) || exact < 0 || exact > MAX_STOCK) throw new UserError("رقم غير صحيح / Invalid number");
  let before = 0;
  const res = await db.transaction(async (tx) => {
    const s = await lockOpenSession(tx, sessionId);
    const [v] = await tx.select({ stock: V.stockQuantity }).from(V).where(eq(V.id, variantId)).for("update");
    if (!v) throw new UserError("Not found");
    before = v.stock;
    const stock = await moveStock(tx, { variantId, delta: exact - v.stock, type: "adjustment", note: `جرد: ${s.name}`, userId, stocktakeSessionId: s.id });
    return { variantId, stock, diff: await variantDiff(tx, s.id, variantId) };
  });
  if (before !== res.stock) afterChange(variantId, before, res.stock);
  return res;
}

export type UndoResult = StockResult & { productId: number; delta: number; nameAr: string; nameEn: string; labelAr: string; labelEn: string };

/** Reverts the user's latest not-yet-undone movement in this session (logged as a new movement). */
export async function undoLast(userId: string, sessionId: number): Promise<UndoResult> {
  const r = schema.stockMovements;
  try {
    const res = await db.transaction(async (tx) => {
      const s = await lockOpenSession(tx, sessionId);
      const [last] = await tx
        .select()
        .from(M)
        .where(
          and(
            eq(M.stocktakeSessionId, s.id),
            eq(M.userId, userId),
            isNull(M.revertsMovementId),
            sql`not exists (select 1 from ${r} r2 where r2.reverts_movement_id = ${qcol(M)})`,
          ),
        )
        .orderBy(desc(M.id))
        .limit(1)
        .for("update");
      if (!last) throw new UserError("ما في تغيير للتراجع عنه / Nothing to undo");
      const stock = await moveStock(tx, {
        variantId: last.variantId,
        delta: -last.quantity,
        type: "adjustment",
        note: `جرد: ${s.name} (تراجع)`,
        userId,
        stocktakeSessionId: s.id,
        revertsMovementId: last.id,
      });
      return { variantId: last.variantId, stock, delta: -last.quantity, diff: await variantDiff(tx, s.id, last.variantId) };
    });
    afterChange(res.variantId, res.stock - res.delta, res.stock);
    const v = await db.query.productVariants.findFirst({
      where: eq(V.id, res.variantId),
      with: { product: true, options: { with: { value: { with: { attribute: true } } } } },
    });
    const l = v ? variantLabels(v.options) : { ar: "", en: "" };
    return { ...res, productId: v?.productId ?? 0, nameAr: v?.product.nameAr ?? "", nameEn: v?.product.nameEn ?? "", labelAr: l.ar, labelEn: l.en };
  } catch (e) {
    if (e instanceof OutOfStockError) throw new UserError(outOfStockMessage(e));
    throw e;
  }
}

export async function markChecked(userId: string, sessionId: number, productId: number, checked: boolean) {
  await db.transaction(async (tx) => {
    await lockOpenSession(tx, sessionId);
    if (checked) {
      await tx.insert(C).values({ sessionId, productId, userId }).onConflictDoUpdate({
        target: [C.sessionId, C.productId],
        set: { userId, checkedAt: new Date() },
      });
    } else {
      await tx.delete(C).where(and(eq(C.sessionId, sessionId), eq(C.productId, productId)));
    }
  });
}

/* ───────────── Product list for the counting screen ───────────── */

export type StocktakeFilters = { q: string; category: number | null; todo: boolean };

export function parseFilters(sp: Record<string, string | string[] | undefined>): StocktakeFilters {
  const one = (k: string) => {
    const v = sp[k];
    return String(Array.isArray(v) ? v[0] : (v ?? "")).trim();
  };
  return { q: one("q").slice(0, 100), category: Number(one("category")) || null, todo: one("todo") === "1" };
}

export function filtersQuery(f: StocktakeFilters, extra: Record<string, string> = {}) {
  const u = new URLSearchParams();
  if (f.q) u.set("q", f.q);
  if (f.category) u.set("category", String(f.category));
  if (f.todo) u.set("todo", "1");
  for (const [k, v] of Object.entries(extra)) u.set(k, v);
  const s = u.toString();
  return s ? `?${s}` : "";
}

const checkedExpr = (sessionId: number) =>
  sql<boolean>`exists (select 1 from ${C} c where c.session_id = ${sessionId} and c.product_id = ${qcol(P)})`;

function productWhere(sessionId: number, f: StocktakeFilters) {
  const where: SQL[] = [ne(P.status, "archived")];
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(
      or(
        ilike(P.nameAr, like),
        ilike(P.nameEn, like),
        sql`exists (select 1 from ${V} v where v.product_id = ${qcol(P)} and v.sku ilike ${like})`,
        sql`exists (select 1 from ${V} v
              join ${schema.variantAttributeValues} vav on vav.variant_id = v.id
              join ${schema.attributeValues} av on av.id = vav.attribute_value_id
              where v.product_id = ${qcol(P)} and (av.value_ar ilike ${like} or av.value_en ilike ${like}))`,
      )!,
    );
  }
  if (f.category) {
    where.push(
      sql`(${P.categoryId} = ${f.category} or ${P.categoryId} in (select id from ${schema.categories} where parent_id = ${f.category}))`,
    );
  }
  if (f.todo) where.push(sql`not ${checkedExpr(sessionId)}`);
  return and(...where);
}

const orderFor = (locale: string) => [asc(locale === "ar" ? P.nameAr : P.nameEn), asc(P.id)];

export async function listProducts(sessionId: number, f: StocktakeFilters, locale: string, limit: number, offset: number) {
  const where = productWhere(sessionId, f);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: P.id,
        nameAr: P.nameAr,
        nameEn: P.nameEn,
        status: P.status,
        image: sql<string | null>`(select url from ${schema.productImages} i where i.product_id = ${qcol(P)} order by i.sort_order, i.id limit 1)`,
        stock: sql<number>`(select coalesce(sum(stock_quantity), 0)::int from ${V} v where v.product_id = ${qcol(P)})`,
        variants: sql<number>`(select count(*)::int from ${V} v where v.product_id = ${qcol(P)})`,
        diff: sql<number>`(select coalesce(sum(m.quantity), 0)::int from ${M} m join ${V} v on v.id = m.variant_id
                            where m.stocktake_session_id = ${sessionId} and v.product_id = ${qcol(P)})`,
        checked: checkedExpr(sessionId),
      })
      .from(P)
      .where(where)
      .orderBy(...orderFor(locale))
      .limit(limit)
      .offset(offset),
    db.select({ total: sql<number>`count(*)::int` }).from(P).where(where),
  ]);
  return { rows, total };
}

export async function sessionProgress(sessionId: number) {
  const [r] = await db
    .select({
      total: sql<number>`count(*)::int`,
      checked: sql<number>`count(*) filter (where ${checkedExpr(sessionId)})::int`,
    })
    .from(P)
    .where(ne(P.status, "archived"));
  return r;
}

/** Next unchecked product after `currentId` in the list order (wraps around). */
export async function nextUnchecked(sessionId: number, f: StocktakeFilters, locale: string, currentId: number) {
  const rows = await db
    .select({ id: P.id, checked: checkedExpr(sessionId) })
    .from(P)
    .where(productWhere(sessionId, { ...f, todo: false }))
    .orderBy(...orderFor(locale))
    .limit(5000);
  const i = rows.findIndex((r) => r.id === currentId);
  const ordered = i < 0 ? rows : [...rows.slice(i + 1), ...rows.slice(0, i)];
  return ordered.find((r) => !r.checked && r.id !== currentId)?.id ?? null;
}

/* ───────────── Product screen ───────────── */

export type CountRow = { variantId: number; size: string; sku: string; stock: number; diff: number; inactive: boolean };
export type CountGroup = { key: string; label: string; hex: string | null; rows: CountRow[] };

export async function productForCount(sessionId: number, productId: number, locale: string) {
  const product = await db.query.products.findFirst({
    where: eq(P.id, productId),
    with: {
      images: { limit: 1, orderBy: (i, { asc: a }) => [a(i.sortOrder), a(i.id)] },
      variants: { with: { options: { with: { value: { with: { attribute: true } } } } }, orderBy: (v, { asc: a }) => [a(v.id)] },
    },
  });
  if (!product || product.status === "archived") return null;

  const diffs = await db
    .select({ variantId: M.variantId, d: sql<number>`coalesce(sum(${M.quantity}), 0)::int` })
    .from(M)
    .innerJoin(V, eq(V.id, M.variantId))
    .where(and(eq(M.stocktakeSessionId, sessionId), eq(V.productId, productId)))
    .groupBy(M.variantId);
  const diffOf = new Map(diffs.map((d) => [d.variantId, d.d]));
  const [checked] = await db
    .select({ x: sql`1` })
    .from(C)
    .where(and(eq(C.sessionId, sessionId), eq(C.productId, productId)));

  const loc = (v: { valueAr: string; valueEn: string }) => (locale === "ar" ? v.valueAr || v.valueEn : v.valueEn || v.valueAr);
  const groups = new Map<string, CountGroup & { sort: number[] }>();
  const sizeSort = new Map<number, number>();

  for (const v of product.variants) {
    const opts = [...v.options].sort((a, b) => a.value.attribute.sortOrder - b.value.attribute.sortOrder);
    const size = opts.find((o) => o.value.attribute.code === "size");
    const rest = opts.filter((o) => o !== size);
    const key = rest.map((o) => o.value.id).join("-") || "_";
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        label: rest.map((o) => loc(o.value)).join(" / "),
        hex: rest.find((o) => o.value.colorHex)?.value.colorHex ?? null,
        rows: [],
        sort: rest.map((o) => o.value.sortOrder),
      };
      groups.set(key, g);
    }
    sizeSort.set(v.id, size?.value.sortOrder ?? 0);
    g.rows.push({
      variantId: v.id,
      size: size ? loc(size.value) : g.label || v.sku,
      sku: v.sku,
      stock: v.stockQuantity,
      diff: diffOf.get(v.id) ?? 0,
      inactive: !v.isActive,
    });
  }

  const cmp = (a: number[], b: number[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
    return 0;
  };
  const list = [...groups.values()].sort((a, b) => cmp(a.sort, b.sort) || a.label.localeCompare(b.label));
  for (const g of list) g.rows.sort((a, b) => (sizeSort.get(a.variantId)! - sizeSort.get(b.variantId)!) || a.variantId - b.variantId);

  return {
    product,
    image: product.images[0]?.url ?? null,
    checked: Boolean(checked),
    groups: list.map((g): CountGroup => ({ key: g.key, label: g.label, hex: g.hex, rows: g.rows })),
  };
}

/* ───────────── Summary ───────────── */

export async function sessionSummary(sessionId: number) {
  const label = (col: "value_ar" | "value_en") =>
    sql<string>`(select string_agg(av.${sql.raw(col)}, ' / ' order by a.sort_order)
      from ${schema.variantAttributeValues} vav
      join ${schema.attributeValues} av on av.id = vav.attribute_value_id
      join ${schema.attributes} a on a.id = av.attribute_id
      where vav.variant_id = ${qcol(V)})`;
  const rows = await db
    .select({
      variantId: V.id,
      sku: V.sku,
      productId: P.id,
      nameAr: P.nameAr,
      nameEn: P.nameEn,
      labelAr: label("value_ar"),
      labelEn: label("value_en"),
      stock: V.stockQuantity,
      cost: sql<string | null>`coalesce(${V.costPrice}, ${P.costPrice})`,
      net: sql<number>`sum(${M.quantity})::int`,
      moves: sql<number>`count(*)::int`,
    })
    .from(M)
    .innerJoin(V, eq(V.id, M.variantId))
    .innerJoin(P, eq(P.id, V.productId))
    .where(eq(M.stocktakeSessionId, sessionId))
    .groupBy(V.id, P.id)
    .orderBy(asc(P.nameAr), asc(P.id), asc(V.id));

  let added = 0;
  let removed = 0;
  let value = 0;
  for (const r of rows) {
    if (r.net > 0) added += r.net;
    else removed += -r.net;
    value += r.net * Number(r.cost ?? 0);
  }
  return { rows, added, removed, value: Math.round(value * 100) / 100 };
}

export async function listSessions(limit = 30) {
  return db
    .select({
      s: S,
      user: schema.users.name,
      checked: sql<number>`(select count(*)::int from ${C} c where c.session_id = ${qcol(S)})`,
      moves: sql<number>`(select count(*)::int from ${M} m where m.stocktake_session_id = ${qcol(S)})`,
    })
    .from(S)
    .leftJoin(schema.users, eq(schema.users.id, S.userId))
    .orderBy(desc(S.startedAt))
    .limit(limit);
}
