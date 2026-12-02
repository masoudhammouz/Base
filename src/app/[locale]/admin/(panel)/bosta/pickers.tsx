"use client";

import { useMemo, useState } from "react";
import { useLocale } from "next-intl";
import { ActionForm } from "@/components/form";
import { useT } from "@/lib/use-t";
import { saveBostaLocationAction, sendToBostaAction } from "./actions";

export type PickerArea = { id: number; name: string; code: string | null };
export type PickerSubArea = PickerArea & { areaId: number };

const label = (a: PickerArea) => (a.code ? `${a.name} (${a.code})` : a.name);

/** Bosta area → sub-area selects (sub-areas filtered by the chosen area). Posts bostaArea + bostaSubArea. */
function AreaPicker({
  areas,
  subAreas,
  areaId,
  subAreaId,
  onChange,
}: {
  areas: PickerArea[];
  subAreas: PickerSubArea[];
  areaId: number | null;
  subAreaId: number | null;
  onChange?: () => void;
}) {
  const t = useT();
  const [area, setArea] = useState(areaId ? String(areaId) : "");
  const [sub, setSub] = useState(subAreaId ? String(subAreaId) : "");
  const subs = useMemo(() => subAreas.filter((s) => String(s.areaId) === area), [subAreas, area]);
  return (
    <>
      <select
        name="bostaArea"
        value={area}
        onChange={(e) => {
          setArea(e.target.value);
          setSub("");
          onChange?.();
        }}
        className="input min-w-0"
        aria-label={t("منطقة بوسطة", "Bosta area")}
      >
        <option value="">{t("— منطقة بوسطة —", "— Bosta area —")}</option>
        {areas.map((a) => (
          <option key={a.id} value={a.id}>
            {label(a)}
          </option>
        ))}
      </select>
      <select
        name="bostaSubArea"
        value={sub}
        onChange={(e) => {
          setSub(e.target.value);
          onChange?.();
        }}
        disabled={!area}
        className="input min-w-0"
        aria-label={t("المنطقة الفرعية", "Sub-area")}
      >
        <option value="">{t("— المنطقة الفرعية —", "— Sub-area —")}</option>
        {subs.map((s) => (
          <option key={s.id} value={s.id}>
            {label(s)}
          </option>
        ))}
      </select>
    </>
  );
}

/** One row of the linking screen: our city / neighbourhood → Bosta area / sub-area. */
export function LocationRow({
  city,
  area,
  orders,
  areaId,
  subAreaId,
  areas,
  subAreas,
}: {
  city: string;
  area: string;
  orders: number;
  areaId: number | null;
  subAreaId: number | null;
  areas: PickerArea[];
  subAreas: PickerSubArea[];
}) {
  const t = useT();
  const locale = useLocale();
  return (
    <ActionForm action={saveBostaLocationAction} className="grid gap-2 border-b py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="city" value={city} />
      <input type="hidden" name="area" value={area} />
      <div className="min-w-0 text-sm">
        <div className="font-medium break-words">
          {city}
          {area ? ` — ${area}` : <span className="text-neutral-500"> — {t("كل المدينة", "whole city")}</span>}
        </div>
        <div className="text-xs text-neutral-500">
          {orders > 0 && t(`${orders} طلب`, `${orders} orders`)}
          {areaId && subAreaId ? <span className="text-green-700"> ✓ {t("مربوط", "linked")}</span> : areaId ? <span className="text-amber-700"> · {t("ناقص منطقة فرعية", "sub-area missing")}</span> : null}
        </div>
      </div>
      <AreaPicker areas={areas} subAreas={subAreas} areaId={areaId} subAreaId={subAreaId} />
      <button className="btn-secondary">{t("حفظ", "Save")}</button>
    </ActionForm>
  );
}

/** "Send to Bosta" on a confirmed order: area / sub-area pre-filled from the links, both required. */
export function SendToBostaForm({
  orderId,
  city,
  area,
  areaId,
  subAreaId,
  areas,
  subAreas,
  canRemember,
  costLabel,
  retry = false,
}: {
  orderId: number;
  city: string;
  area: string;
  areaId: number | null;
  subAreaId: number | null;
  areas: PickerArea[];
  subAreas: PickerSubArea[];
  canRemember: boolean;
  costLabel: string;
  /** The automatic send failed: the button says "Retry". */
  retry?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  // Remember by default when nothing was linked yet, or when the admin picks something else.
  const [remember, setRemember] = useState(!areaId || !subAreaId);
  return (
    <ActionForm action={sendToBostaAction} className="space-y-2" successText={t("انبعت لبوسطة", "Sent to Bosta")}>
      <input type="hidden" name="id" value={orderId} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="city" value={city} />
      <input type="hidden" name="area" value={area} />
      <div className="grid gap-2">
        <AreaPicker areas={areas} subAreas={subAreas} areaId={areaId} subAreaId={subAreaId} onChange={() => setRemember(true)} />
      </div>
      {!areas.length && <p className="text-xs text-red-600">{t("لازم تعمل مزامنة لمناطق بوسطة أول", "Sync the Bosta areas first")}</p>}
      {canRemember && city && (
        <label className="flex items-center gap-2 text-xs text-neutral-600">
          <input type="checkbox" name="remember" value="1" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          {t(`احفظ الربط لـ «${[city, area].filter(Boolean).join(" — ")}»`, `Remember for “${[city, area].filter(Boolean).join(" — ")}”`)}
        </label>
      )}
      <p className="text-xs text-neutral-500">
        {t("المبلغ اللي بتحصّله بوسطة", "Bosta collects")}: <b dir="ltr">{costLabel}</b>
      </p>
      <button className="btn-primary w-full">{retry ? t("إعادة المحاولة", "Retry") : t("إرسال لبوسطة", "Send to Bosta")}</button>
    </ActionForm>
  );
}
