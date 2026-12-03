"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { useT } from "@/lib/use-t";
import type { OrderStatus } from "@/lib/orders";
import { bulkSetOrderStatus, type BulkResult } from "./bulk-actions";

/** Most orders per apply; sent to the server in small groups (see bulk-actions.ts). */
const MAX_BATCH = 50;
const CHUNK = 4;

type Row = { id: number; orderNumber: number; status: OrderStatus };
type Ctx = { selected: Set<number>; toggle: (id: number) => void; toggleAll: () => void; rows: Row[] };
const BulkCtx = createContext<Ctx | null>(null);
const useBulk = () => useContext(BulkCtx)!;

type ClientResult = Omit<BulkResult, "reason"> & { reason?: BulkResult["reason"] | "network" };

export function BulkOrders({
  rows,
  statuses,
  labels,
  transitions,
  bosta,
  children,
}: {
  rows: Row[];
  statuses: readonly OrderStatus[];
  labels: Record<OrderStatus, [string, string]>;
  transitions: Record<OrderStatus, OrderStatus[]>;
  bosta: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [to, setTo] = useState<OrderStatus | "">("");
  const [phase, setPhase] = useState<"idle" | "confirm" | "running" | "results">("idle");
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<ClientResult[]>([]);

  // Selection only ever covers the orders shown on this page (current filters).
  const visible = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const selected = useMemo(() => new Set([...picked].filter((id) => visible.has(id))), [picked, visible]);
  const selRows = rows.filter((r) => selected.has(r.id));
  const label = (st: OrderStatus) => t(...labels[st]);

  const toggle = (id: number) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleAll = () => setPicked(selected.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));

  useEffect(() => {
    if (phase !== "confirm" && phase !== "results") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPhase("idle");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  // Preview for the confirmation (the server checks again).
  const willChange = to ? selRows.filter((r) => r.status !== to && transitions[r.status].includes(to)) : [];
  const same = to ? selRows.filter((r) => r.status === to).length : 0;
  const blocked = new Map<OrderStatus, number>();
  if (to) for (const r of selRows) if (r.status !== to && !transitions[r.status].includes(to)) blocked.set(r.status, (blocked.get(r.status) ?? 0) + 1);

  async function apply() {
    if (!to) return;
    const ids = selRows.map((r) => r.id);
    const target = to;
    setPhase("running");
    setProgress(0);
    const out: ClientResult[] = [];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const part = ids.slice(i, i + CHUNK);
      try {
        const r = await bulkSetOrderStatus({ ids: part, to: target });
        if ("error" in r) throw new Error(r.error);
        out.push(...r.results);
      } catch (e) {
        console.error(e);
        for (const id of part) out.push({ id, orderNumber: rows.find((x) => x.id === id)?.orderNumber ?? null, outcome: "failed", reason: "network" });
      }
      setProgress(Math.min(ids.length, i + part.length));
    }
    setResults(out);
    // Failed ones (and Bosta warnings) stay selected; the rest are cleared.
    setPicked(new Set(out.filter((r) => r.outcome === "failed" || r.bostaError).map((r) => r.id)));
    setPhase("results");
    router.refresh();
  }

  const reasonText = (r: ClientResult) => {
    if (r.reason === "not_found") return t("الطلب غير موجود", "Order not found");
    if (r.reason === "same") return t("بنفس الحالة أصلاً", "Already in this status");
    if (r.reason === "transition") return r.from ? t(`ما بيتحوّل من «${label(r.from)}»`, `Can't change from “${label(r.from)}”`) : t("انتقال غير مسموح", "Transition not allowed");
    if (r.reason === "network") return t("انقطع الاتصال أو انتهت المهلة — افتح الطلب وتأكد", "Connection error or timeout — open the order to check");
    if (r.reason === "error") return t("صار خطأ أثناء الحفظ — جرّب مرة ثانية", "Error while saving — try again");
    return "";
  };
  const bostaText = (e: string) =>
    e === "location"
      ? t("المنطقة مش مربوطة ببوسطة", "Area not linked to Bosta")
      : e.startsWith("unsaved:")
        ? t("انبعت لبوسطة بس ما انحفظ هون — افتح الطلب", "Created on Bosta but not saved here — open the order")
        : e;

  const counts = {
    done: results.filter((r) => r.outcome === "done" && !r.bostaError).length,
    warn: results.filter((r) => r.bostaError).length,
    skipped: results.filter((r) => r.outcome === "skipped").length,
    failed: results.filter((r) => r.outcome === "failed").length,
  };
  const tooMany = selected.size > MAX_BATCH;
  const showBar = selected.size > 0 || phase !== "idle";

  return (
    <BulkCtx.Provider value={{ selected, toggle, toggleAll, rows }}>
      {children}

      {showBar && <div className="h-28" aria-hidden />}

      {showBar && phase === "idle" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(0,0,0,0.06)] lg:start-60">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{t(`${selected.size} محدد`, `${selected.size} selected`)}</span>
            <button type="button" onClick={() => setPicked(new Set())} className="text-sm text-neutral-500 underline">
              {t("إلغاء التحديد", "Clear")}
            </button>
            <div className="flex w-full gap-2 sm:ms-auto sm:w-auto">
              <select value={to} onChange={(e) => setTo(e.target.value as OrderStatus | "")} className="input min-w-0 flex-1 sm:w-48" aria-label={t("الحالة الجديدة", "New status")}>
                <option value="">{t("اختر الحالة…", "Choose status…")}</option>
                {statuses.map((st) => (
                  <option key={st} value={st}>
                    {label(st)}
                  </option>
                ))}
              </select>
              <button type="button" disabled={!to || tooMany} onClick={() => setPhase("confirm")} className="btn-primary shrink-0 disabled:opacity-50">
                {t("تطبيق", "Apply")}
              </button>
            </div>
            {tooMany && <p className="w-full text-xs text-red-600">{t(`الحد الأقصى ${MAX_BATCH} طلب بالمرة`, `Max ${MAX_BATCH} orders at a time`)}</p>}
          </div>
        </div>
      )}

      {phase !== "idle" && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => phase !== "running" && setPhase("idle")} />
          <div className="relative flex max-h-[85vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-w-lg sm:rounded-2xl">
            {phase === "confirm" && to && (
              <>
                <div className="overflow-y-auto p-5">
                  <h2 className="text-lg font-bold">{t("تأكيد تغيير الحالة", "Confirm status change")}</h2>
                  <ul className="mt-3 space-y-2 text-sm">
                    <li>
                      {t(`${willChange.length} طلب رح يتحوّل إلى «${label(to)}»`, `${willChange.length} order(s) will change to “${label(to)}”`)}
                    </li>
                    {same > 0 && <li className="text-neutral-500">{t(`${same} بنفس الحالة أصلاً — رح يتخطّاهم`, `${same} already in this status — skipped`)}</li>}
                    {[...blocked].map(([st, n]) => (
                      <li key={st} className="text-neutral-500">
                        {t(`${n} من «${label(st)}» ما بيتحوّلوا — رح يتخطّاهم`, `${n} from “${label(st)}” can't change — skipped`)}
                      </li>
                    ))}
                    {(to === "cancelled" || to === "returned") && willChange.length > 0 && (
                      <li className="rounded-lg bg-amber-50 p-2 text-amber-800">{t("القطع ترجع للمخزون، وهاي الحالة نهائية.", "Items go back to stock, and this status is final.")}</li>
                    )}
                    {to === "confirmed" && bosta && willChange.length > 0 && (
                      <li className="rounded-lg bg-blue-50 p-2 text-blue-800">{t("الطلبات المؤكدة رح تنبعت لبوسطة تلقائياً، وحدة وحدة.", "Confirmed orders will be sent to Bosta automatically, one by one.")}</li>
                    )}
                  </ul>
                </div>
                <div className="flex gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  <button type="button" onClick={apply} disabled={willChange.length === 0} className="btn-primary flex-1 disabled:opacity-50">
                    {t("تأكيد", "Confirm")}
                  </button>
                  <button type="button" onClick={() => setPhase("idle")} className="btn-secondary flex-1">
                    {t("رجوع", "Back")}
                  </button>
                </div>
              </>
            )}

            {phase === "running" && (
              <div className="p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]" aria-live="polite">
                <p className="font-semibold">{t("جاري التطبيق… لا تسكّر الصفحة", "Applying… keep this page open")}</p>
                <p className="mt-1 text-sm text-neutral-500" dir="ltr">
                  {progress} / {selected.size}
                </p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100">
                  <div className="h-full bg-primary transition-all" style={{ width: `${selected.size ? (progress / selected.size) * 100 : 0}%` }} />
                </div>
              </div>
            )}

            {phase === "results" && (
              <>
                <div className="overflow-y-auto p-5">
                  <h2 className="text-lg font-bold">{t("النتيجة", "Result")}</h2>
                  <p className="mt-1 text-sm text-neutral-600">
                    {t(
                      `✓ ${counts.done} · ⚠ ${counts.warn} · تخطّي ${counts.skipped} · ✗ ${counts.failed}`,
                      `✓ ${counts.done} · ⚠ ${counts.warn} · skipped ${counts.skipped} · ✗ ${counts.failed}`,
                    )}
                  </p>
                  {(counts.failed > 0 || counts.warn > 0) && (
                    <p className="mt-1 text-xs text-neutral-500">{t("الطلبات اللي فشلت أو فيها تنبيه بوسطة ضلّت محددة.", "Failed orders and Bosta warnings stay selected.")}</p>
                  )}
                  <ul className="mt-3 divide-y text-sm">
                    {results.map((r) => (
                      <li key={r.id} className="flex items-start gap-2 py-2">
                        <span aria-hidden className={r.outcome === "failed" ? "text-red-600" : r.bostaError ? "text-amber-600" : r.outcome === "skipped" ? "text-neutral-400" : "text-green-600"}>
                          {r.outcome === "failed" ? "✗" : r.bostaError ? "⚠" : r.outcome === "skipped" ? "–" : "✓"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link href={`/admin/orders/${r.id}`} className="font-semibold text-primary hover:underline">
                            #{r.orderNumber ?? r.id}
                          </Link>
                          <span className="ms-2 text-neutral-600">
                            {r.outcome === "done" ? t("تغيّرت الحالة", "Status changed") : r.outcome === "skipped" ? t("تخطّي", "Skipped") : t("فشل", "Failed")}
                          </span>
                          {r.reason && <p className="text-xs text-neutral-500">{reasonText(r)}</p>}
                          {r.bostaError && <p className="break-words text-xs text-amber-700">{t("بوسطة: ", "Bosta: ")}{bostaText(r.bostaError)}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  <button type="button" onClick={() => setPhase("idle")} className="btn-secondary w-full">
                    {t("تم", "Done")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </BulkCtx.Provider>
  );
}

export function SelectAllOrders() {
  const t = useT();
  const { selected, toggleAll, rows } = useBulk();
  const all = rows.length > 0 && selected.size === rows.length;
  return (
    <label className="-m-2 inline-flex cursor-pointer p-2">
      <input
        type="checkbox"
        className="h-5 w-5 accent-primary"
        checked={all}
        ref={(el) => {
          if (el) el.indeterminate = selected.size > 0 && !all;
        }}
        onChange={toggleAll}
        aria-label={t("تحديد كل طلبات الصفحة", "Select all orders on this page")}
      />
    </label>
  );
}

export function SelectOrder({ id, orderNumber }: { id: number; orderNumber: number }) {
  const t = useT();
  const { selected, toggle } = useBulk();
  return (
    <label className="-m-3 inline-flex cursor-pointer p-3">
      <input
        type="checkbox"
        className="h-5 w-5 accent-primary"
        checked={selected.has(id)}
        onChange={() => toggle(id)}
        aria-label={t(`تحديد الطلب #${orderNumber}`, `Select order #${orderNumber}`)}
      />
    </label>
  );
}
