"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";
import { useT } from "@/lib/use-t";
import type { CountGroup } from "@/lib/stocktake";
import { changeStock, markChecked, setStock, undoLast, type CountResult } from "../actions";

const BATCH_MS = 400;
const MAX_CHUNK = 50;

type Op = { kind: "delta"; d: number } | { kind: "set"; v: number };
type VState = {
  /** Last stock confirmed by the server. */
  server: number;
  /** Session difference confirmed by the server. */
  diff: number;
  /** Taps not sent yet (batched). */
  pending: number;
  /** Sent (or queued) and not answered yet, in order. */
  ops: Op[];
  chain: Promise<void>;
  timer: ReturnType<typeof setTimeout> | null;
  error: string | null;
};
/** What the UI renders for one variant. */
type RowView = { value: number; diff: number; saving: boolean; error: boolean };

function shown(s: VState) {
  let x = s.server;
  for (const o of s.ops) x = o.kind === "delta" ? x + o.d : o.v;
  return x + s.pending;
}

function makeEngine(groups: CountGroup[]) {
  const m = new Map<number, VState>();
  for (const g of groups)
    for (const r of g.rows) m.set(r.variantId, { server: r.stock, diff: r.diff, pending: 0, ops: [], chain: Promise.resolve(), timer: null, error: null });
  return m;
}

function snapshot(m: Map<number, VState>) {
  const out: Record<number, RowView> = {};
  for (const [id, s] of m) {
    const value = shown(s);
    out[id] = { value, diff: s.diff + (value - s.server), saving: s.pending !== 0 || s.ops.length > 0, error: Boolean(s.error) };
  }
  return out;
}

export function Counter({
  sessionId,
  productId,
  groups,
  initiallyChecked,
  nextHref,
  backHref,
  header,
}: {
  sessionId: number;
  productId: number;
  groups: CountGroup[];
  initiallyChecked: boolean;
  nextHref: string | null;
  backHref: string;
  header: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mutable per-variant engine (timers + promise chains) lives in a ref; the UI renders `view`.
  const engineRef = useRef<Map<number, VState> | null>(null);
  const [view, setView] = useState(() => snapshot(makeEngine(groups)));
  const engine = useCallback(() => (engineRef.current ??= makeEngine(groups)), [groups]);
  const publish = useCallback(() => setView(snapshot(engine())), [engine]);

  const showToast = useCallback((text: string, error = false) => {
    setToast({ text, error });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), error ? 5000 : 2500);
  }, []);

  /** Queue one request on the variant's chain: never two requests in flight for the same variant. */
  const enqueue = useCallback(
    (id: number, op: Op) => {
      const s = engine().get(id)!;
      s.ops.push(op);
      s.chain = s.chain.then(async () => {
        let res: CountResult;
        try {
          res = op.kind === "delta" ? await changeStock(id, op.d, sessionId) : await setStock(id, op.v, sessionId);
        } catch {
          res = { ok: false, variantId: id, message: t("انقطع الاتصال — ما انحفظ", "Connection lost — not saved") };
        }
        s.ops.shift();
        if (res.ok) {
          s.server = res.stock;
          s.diff = res.diff;
          s.error = null;
        } else {
          // Revert: drop what wasn't sent and resync with the real numbers.
          if (res.stock !== undefined) s.server = res.stock;
          if (res.diff !== undefined) s.diff = res.diff;
          s.pending = 0;
          if (s.timer) clearTimeout(s.timer);
          s.timer = null;
          s.error = res.message;
          showToast(res.message, true);
        }
        publish();
      });
      publish();
    },
    [engine, publish, sessionId, showToast, t],
  );

  const flush = useCallback(
    (id: number) => {
      const s = engine().get(id)!;
      if (s.timer) clearTimeout(s.timer);
      s.timer = null;
      while (s.pending !== 0) {
        const d = Math.max(-MAX_CHUNK, Math.min(MAX_CHUNK, s.pending));
        s.pending -= d;
        enqueue(id, { kind: "delta", d });
      }
      return s.chain;
    },
    [engine, enqueue],
  );

  const flushAll = useCallback(async () => {
    await Promise.all([...engine().keys()].map((id) => flush(id)));
  }, [engine, flush]);

  const tap = (id: number, d: number) => {
    const s = engine().get(id)!;
    if (shown(s) + d < 0) {
      showToast(t("ما بتنزل تحت الصفر", "Can't go below zero"), true);
      return;
    }
    s.error = null;
    s.pending += d;
    if (s.timer) clearTimeout(s.timer);
    s.timer = setTimeout(() => flush(id), Math.abs(s.pending) >= MAX_CHUNK ? 0 : BATCH_MS);
    publish();
  };

  const setExact = (id: number, v: number) => {
    const s = engine().get(id)!;
    if (s.timer) clearTimeout(s.timer);
    s.timer = null;
    s.pending = 0;
    if (v !== shown(s)) enqueue(id, { kind: "set", v });
    else publish();
  };

  // Send batched taps when leaving the page / hiding the app; warn if still saving.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flushAll();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const dirty = [...engine().values()].some((s) => s.pending !== 0 || s.ops.length > 0);
      if (dirty) {
        void flushAll();
        e.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      void flushAll(); // unmount (client navigation): don't lose the last taps
    };
  }, [engine, flushAll]);

  const rows = Object.values(view);
  const saving = rows.some((r) => r.saving);
  const total = rows.reduce((a, r) => a + r.value, 0);
  const totalDiff = rows.reduce((a, r) => a + r.diff, 0);

  const onUndo = async () => {
    setBusy(true);
    await flushAll();
    const res = await undoLast(sessionId);
    setBusy(false);
    if (!res.ok) return showToast(res.message, true);
    const s = engine().get(res.variantId);
    if (s) {
      s.server = res.stock;
      s.diff = res.diff;
      publish();
    }
    const where = `${t(res.nameAr, res.nameEn)}${res.labelAr ? ` — ${t(res.labelAr, res.labelEn)}` : ""}`;
    showToast(`${t("تم التراجع", "Undone")}: ${fmt(res.delta)} · ${where}`);
  };

  const onDone = async () => {
    setBusy(true);
    await flushAll();
    if ([...engine().values()].some((s) => s.error)) {
      setBusy(false);
      return showToast(t("في تغييرات ما انحفظت، راجعها", "Some changes failed, check them"), true);
    }
    const res = await markChecked(sessionId, productId, true);
    if (!res.ok) {
      setBusy(false);
      return showToast(res.message ?? "Error", true);
    }
    router.push(nextHref ?? backHref);
  };

  return (
    <>
      {/* Sticky header; covers the admin top bar while scrolling (more room on a phone). */}
      <div className="sticky top-0 z-30 -mx-4 -mt-4 mb-3 space-y-2 border-b bg-white px-4 py-2.5 lg:-mx-6 lg:-mt-6 lg:px-6">
      {header}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm text-neutral-600">
          {t("المجموع", "Total")}: <b className="text-lg text-neutral-900">{total}</b>
          {totalDiff !== 0 && <DiffBadge d={totalDiff} />}
          <span
            aria-live="polite"
            title={saving ? t("جارٍ الحفظ…", "Saving…") : t("محفوظ", "Saved")}
            className={`inline-block h-2.5 w-2.5 rounded-full transition ${saving ? "animate-pulse bg-amber-500" : "bg-green-500"}`}
          />
          <span className="sr-only">{saving ? t("جارٍ الحفظ…", "Saving…") : t("محفوظ", "Saved")}</span>
        </span>
        <button type="button" onClick={onUndo} disabled={busy} className="btn-secondary min-h-11 px-3">
          ↶ {t("تراجع", "Undo")}
        </button>
      </div>
      </div>

      <div className="space-y-4 pb-4">
        {groups.map((g) => (
          <section key={g.key} className="overflow-hidden rounded-2xl border bg-white">
            {g.label && (
              <h2 className="flex items-center gap-2 border-b bg-neutral-50 px-4 py-2.5 font-semibold">
                {g.hex && <span className="h-4 w-4 rounded-full border" style={{ background: g.hex }} />}
                {g.label}
                <span className="ms-auto text-sm font-normal text-neutral-500">
                  {g.rows.reduce((a, r) => a + (view[r.variantId]?.value ?? 0), 0)}
                </span>
              </h2>
            )}
            <ul className="divide-y">
              {g.rows.map((r) => {
                const s = view[r.variantId];
                const value = s.value;
                const diff = s.diff;
                const rowSaving = s.saving;
                return (
                  <li
                    key={r.variantId}
                    className={`flex items-center gap-2 px-3 py-2 sm:px-4 ${s.error ? "bg-red-50" : diff !== 0 ? "bg-amber-50" : ""}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <span className="truncate">{r.size}</span>
                        {r.inactive && <span className="rounded bg-neutral-200 px-1 text-[10px] font-normal">{t("مخفي", "Hidden")}</span>}
                      </p>
                      <p className="flex items-center gap-1.5 text-xs text-neutral-500">
                        <span dir="ltr" className="truncate">{r.sku}</span>
                        {diff !== 0 && <DiffBadge d={diff} />}
                        {rowSaving && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-amber-500" />}
                      </p>
                    </div>
                    <div dir="ltr" className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={t("ناقص واحد", "Minus one")}
                        onClick={() => tap(r.variantId, -1)}
                        disabled={value <= 0}
                        className="h-14 w-14 touch-manipulation select-none rounded-xl border-2 border-neutral-300 bg-white text-3xl font-bold leading-none text-neutral-800 active:scale-95 active:bg-neutral-100 disabled:opacity-30"
                      >
                        −
                      </button>
                      {editing === r.variantId ? (
                        <ExactInput
                          initial={value}
                          onDone={(v) => {
                            setEditing(null);
                            if (v !== null) setExact(r.variantId, v);
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditing(r.variantId)}
                          aria-label={t("اكتب العدد", "Type exact count")}
                          className={`h-14 w-14 rounded-xl text-2xl font-bold tabular-nums underline decoration-dotted decoration-neutral-300 underline-offset-4 ${value === 0 ? "text-red-600" : ""}`}
                        >
                          {value}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={t("زائد واحد", "Plus one")}
                        onClick={() => tap(r.variantId, 1)}
                        className="h-14 w-14 touch-manipulation select-none rounded-xl bg-primary text-3xl font-bold leading-none text-white active:scale-95 active:opacity-80"
                      >
                        +
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 border-t bg-white/95 p-3 backdrop-blur lg:-mx-6">
        <button type="button" onClick={onDone} disabled={busy} className="btn-primary min-h-14 w-full text-base">
          {busy ? t("جارٍ الحفظ…", "Saving…") : initiallyChecked ? t("تمام ✓ — المنتج التالي", "Done ✓ — next product") : t("جرد هالمنتج تمام ✓", "This product is counted ✓")}
        </button>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed inset-x-3 bottom-24 z-40 mx-auto max-w-md rounded-xl px-4 py-3 text-center text-sm text-white shadow-lg ${toast.error ? "bg-red-600" : "bg-neutral-900"}`}
        >
          {toast.text}
        </div>
      )}
    </>
  );
}

function fmt(d: number) {
  return d > 0 ? `+${d}` : `−${Math.abs(d)}`;
}

function DiffBadge({ d }: { d: number }) {
  return (
    <span dir="ltr" className={`rounded-full px-1.5 text-xs font-bold ${d > 0 ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700"}`}>
      {fmt(d)}
    </span>
  );
}

function ExactInput({ initial, onDone }: { initial: number; onDone: (v: number | null) => void }) {
  const [val, setVal] = useState(String(initial));
  const done = useRef(false);
  const commit = (cancel = false) => {
    if (done.current) return;
    done.current = true;
    const n = Number(val);
    onDone(cancel || val.trim() === "" || !Number.isInteger(n) || n < 0 ? null : Math.min(n, 100000));
  };
  return (
    <input
      autoFocus
      type="number"
      inputMode="numeric"
      pattern="[0-9]*"
      min={0}
      value={val}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") commit(true);
      }}
      className="input h-14 w-20 text-center text-2xl font-bold"
    />
  );
}
