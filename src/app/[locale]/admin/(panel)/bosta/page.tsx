import { notFound } from "next/navigation";
import { asc, desc, eq, max, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { requirePageUser } from "@/lib/auth";
import { bostaEnabled } from "@/lib/bosta/client";
import { locationKey } from "@/lib/bosta/orders";
import { tr } from "@/lib/t";
import { formatDate, formatPrice } from "@/lib/utils";
import { STATUS_LABELS } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { Link } from "@/i18n/navigation";
import { ActionForm } from "@/components/form";
import { Card, PageHeader } from "@/components/ui";
import { saveBostaAreaZoneAction, saveBostaStatusMapAction, syncBostaAreasAction } from "./actions";
import { LocationRow } from "./pickers";

const ROW_LIMIT = 300;

/** Same key as locationKey() in src/lib/bosta/orders.ts. */
const keySql = (col: unknown) => sql<string>`left(regexp_replace(lower(btrim(coalesce(${col}, ''))), '\\s+', ' ', 'g'), 120)`;

export default async function BostaPage({ params, searchParams }: PageProps<"/[locale]/admin/bosta">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  if (!bostaEnabled()) notFound();
  const t = tr(locale);
  const onlyUnlinked = sp.show === "unlinked";
  const q = locationKey(typeof sp.q === "string" ? sp.q : "");

  const o = schema.orders;
  const ck = keySql(o.city);
  const ak = keySql(o.area);
  const hasCity = sql`length(btrim(coalesce(${o.city}, ''))) >= 1`;
  const [areas, subAreas, lastSync, pairs, cities, links] = await Promise.all([
    db.select({ id: schema.bostaAreas.bostaId, name: schema.bostaAreas.name, code: schema.bostaAreas.code }).from(schema.bostaAreas).where(eq(schema.bostaAreas.active, true)).orderBy(asc(schema.bostaAreas.name)),
    db
      .select({ id: schema.bostaSubAreas.bostaId, areaId: schema.bostaSubAreas.areaBostaId, name: schema.bostaSubAreas.name, code: schema.bostaSubAreas.code })
      .from(schema.bostaSubAreas)
      .where(eq(schema.bostaSubAreas.active, true))
      .orderBy(asc(schema.bostaSubAreas.name)),
    db.select({ at: max(schema.bostaAreas.syncedAt) }).from(schema.bostaAreas),
    db
      .select({ city: sql<string>`min(btrim(${o.city}))`, area: sql<string>`min(btrim(${o.area}))`, ck, ak, n: sql<number>`count(*)::int` })
      .from(o)
      .where(sql`${hasCity} and length(btrim(coalesce(${o.area}, ''))) >= 1`)
      .groupBy(ck, ak),
    db.select({ city: sql<string>`min(btrim(${o.city}))`, ck, n: sql<number>`count(*)::int` }).from(o).where(hasCity).groupBy(ck),
    db.select().from(schema.bostaLocationMap),
  ]);
  const [settings, zones, areaRows, statusRows] = await Promise.all([
    getSettings(),
    db.select().from(schema.shippingZones).orderBy(asc(schema.shippingZones.sortOrder), asc(schema.shippingZones.id)),
    db
      .select({
        id: schema.bostaAreas.bostaId,
        name: schema.bostaAreas.name,
        code: schema.bostaAreas.code,
        zoneId: schema.bostaAreas.shippingZoneId,
        subs: sql<number>`(select count(*)::int from ${schema.bostaSubAreas} s where s.area_bosta_id = ${qcol(schema.bostaAreas, "bosta_id")} and s.active)`,
      })
      .from(schema.bostaAreas)
      .where(eq(schema.bostaAreas.active, true))
      .orderBy(asc(schema.bostaAreas.name)),
    db
      .select({
        status: schema.bostaStatusMap.bostaStatus,
        orderStatus: schema.bostaStatusMap.orderStatus,
        reviewed: schema.bostaStatusMap.reviewed,
        seen: schema.bostaStatusMap.seenCount,
        lastSeen: schema.bostaStatusMap.lastSeenAt,
        orders: sql<number>`(select count(*)::int from ${schema.orders} o where o.bosta_status = ${qcol(schema.bostaStatusMap, "bosta_status")} and o.bosta_order_id is not null)`,
      })
      .from(schema.bostaStatusMap)
      .orderBy(asc(schema.bostaStatusMap.reviewed), desc(schema.bostaStatusMap.lastSeenAt)),
  ]);
  const unmappedStatuses = statusRows.filter((r) => !r.reviewed).length;
  const pricedAreas = areaRows.filter((a) => a.zoneId).length;

  type Row = { city: string; area: string; key: string; n: number; areaId: number | null; subAreaId: number | null };
  const rows = new Map<string, Row>();
  for (const c of cities) rows.set(`${c.ck}|`, { city: c.city, area: "", key: `${c.ck}|`, n: c.n, areaId: null, subAreaId: null });
  for (const p of pairs) rows.set(`${p.ck}|${p.ak}`, { city: p.city, area: p.area, key: `${p.ck}|${p.ak}`, n: p.n, areaId: null, subAreaId: null });
  for (const l of links) {
    const key = `${l.cityKey}|${l.areaKey}`;
    const r = rows.get(key) ?? { city: l.city, area: l.area, key, n: 0, areaId: null, subAreaId: null };
    rows.set(key, { ...r, areaId: l.bostaAreaId, subAreaId: l.bostaSubAreaId });
  }
  const linked = (r: Row) => !!(r.areaId && r.subAreaId);
  const all = [...rows.values()];
  const list = all
    .filter((r) => !onlyUnlinked || !linked(r))
    .filter((r) => !q || r.key.includes(q))
    // Group each city's default with its neighbourhoods; busiest cities first.
    .sort((a, b) => {
      const ca = rows.get(`${a.key.split("|")[0]}|`)?.n ?? a.n;
      const cb = rows.get(`${b.key.split("|")[0]}|`)?.n ?? b.n;
      return cb - ca || a.key.split("|")[0].localeCompare(b.key.split("|")[0]) || (a.area ? 1 : 0) - (b.area ? 1 : 0) || b.n - a.n;
    });
  const shown = list.slice(0, ROW_LIMIT);
  const unlinkedCount = all.filter((r) => !linked(r)).length;

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={t("ربط بوسطة", "Bosta delivery")}
        subtitle={t("اربط مدن وأحياء الطلبات بمناطق بوسطة، عشان إرسال الطلبات يصير بكبسة.", "Link order cities and neighbourhoods to Bosta areas so sending an order is one click.")}
        actions={
          <Link href="/admin/shipping" className="btn-secondary">
            {t("مناطق التوصيل", "Shipping zones")}
          </Link>
        }
      />

      <Card title={t("مناطق بوسطة", "Bosta areas")}>
        <ActionForm action={syncBostaAreasAction} className="flex flex-wrap items-center justify-between gap-3" successText={t("تمت المزامنة", "Synced")}>
          <input type="hidden" name="locale" value={locale} />
          <p className="text-sm text-neutral-600">
            {t(`${areas.length} منطقة · ${subAreas.length} منطقة فرعية`, `${areas.length} areas · ${subAreas.length} sub-areas`)}
            {lastSync[0]?.at && (
              <span className="text-neutral-500">
                {" "}
                · {t("آخر مزامنة", "Last sync")}: {formatDate(lastSync[0].at, locale)}
              </span>
            )}
          </p>
          <button className="btn-primary">{t("مزامنة مناطق بوسطة", "Sync Bosta areas")}</button>
        </ActionForm>
      </Card>

      <Card title={t("سعر التوصيل لكل منطقة بوسطة", "Delivery price per Bosta area")}>
        <p className="mb-3 text-xs text-neutral-500">
          {t(
            `بصفحة الدفع الزبون بيختار «العنوان الكامل» من قائمة بوسطة، وسعر التوصيل من منطقة التوصيل المربوطة. المناطق بدون سعر ما بتظهر للزبون. (${pricedAreas} من ${areaRows.length} مربوطة${pricedAreas ? "" : " — صفحة الدفع القديمة شغّالة لحد ما تربط وحدة على الأقل"})`,
            `At checkout the customer picks a "Full address" from Bosta's list; delivery is priced by the linked zone. Areas without a zone aren't offered. (${pricedAreas} of ${areaRows.length} linked${pricedAreas ? "" : " — the old checkout stays on until at least one is linked"})`,
          )}
        </p>
        {!areaRows.length ? (
          <p className="text-sm text-amber-700">{t("اعمل مزامنة لمناطق بوسطة أول.", "Sync the Bosta areas first.")}</p>
        ) : (
          <div>
            {areaRows.map((a) => (
              <ActionForm key={a.id} action={saveBostaAreaZoneAction} className="grid gap-2 border-b py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="areaId" value={a.id} />
                <div className="min-w-0 text-sm">
                  <div className="font-medium break-words">
                    {a.name}
                    {a.code && <span className="text-neutral-500"> ({a.code})</span>}
                  </div>
                  <div className="text-xs text-neutral-500">
                    {t(`${a.subs} منطقة فرعية`, `${a.subs} sub-areas`)}
                    {!a.zoneId && <span className="text-amber-700"> · {t("ما بتظهر بصفحة الدفع", "not offered at checkout")}</span>}
                  </div>
                </div>
                <select name="zoneId" defaultValue={a.zoneId ?? ""} className="input min-w-0" aria-label={t("منطقة التوصيل", "Delivery zone")}>
                  <option value="">{t("— بدون (ما بتظهر) —", "— none (not offered) —")}</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {(locale === "ar" ? z.nameAr : z.nameEn) + " – " + formatPrice(z.price, settings.currencyCode, locale)}
                      {z.isActive ? "" : t(" (موقوفة)", " (inactive)")}
                    </option>
                  ))}
                </select>
                <button className="btn-secondary">{t("حفظ", "Save")}</button>
              </ActionForm>
            ))}
          </div>
        )}
      </Card>

      <Card title={t("حالات بوسطة", "Bosta statuses")}>
        <p className="mb-3 text-xs text-neutral-500">
          {t(
            "كل حالة بترجع من بوسطة بتنحفظ هون. الحالة الجديدة «غير مربوطة» وما بتغيّر الطلب. لما تربطها، الطلب بيتحرك لقدّام بس (ما برجع لورا)، وبينكتب بسجلّه «تحديث تلقائي من بوسطة».",
            "Every status Bosta returns is saved here. A new one is “unmapped” and doesn't change the order. Once mapped, orders only move forward (never back), and the history says “Automatic Bosta update”.",
          )}
          {unmappedStatuses > 0 && <b className="text-amber-700"> {t(`${unmappedStatuses} غير مربوطة`, `${unmappedStatuses} unmapped`)}</b>}
        </p>
        {!statusRows.length ? (
          <p className="text-sm text-neutral-500">{t("لسا ما وصلت أي حالة من بوسطة.", "No status from Bosta yet.")}</p>
        ) : (
          <div>
            {statusRows.map((r) => (
              <ActionForm
                key={r.status}
                action={saveBostaStatusMapAction}
                className={`grid gap-2 border-b py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center ${r.reviewed ? "" : "bg-amber-50 px-2"}`}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="bostaStatus" value={r.status} />
                <div className="min-w-0 text-sm">
                  <div className="font-medium break-words" dir="ltr">
                    {r.status}
                  </div>
                  <div className="text-xs text-neutral-500">
                    {!r.reviewed && <span className="font-medium text-amber-700">{t("جديدة · ", "new · ")}</span>}
                    {t(`${r.orders} طلب حالياً · شوهدت ${r.seen} مرة · آخر مرة ${formatDate(r.lastSeen, locale)}`, `${r.orders} orders now · seen ${r.seen}× · last ${formatDate(r.lastSeen, locale)}`)}
                  </div>
                </div>
                <select name="orderStatus" defaultValue={r.reviewed ? (r.orderStatus ?? "none") : ""} className="input min-w-0" aria-label={t("حالة الطلب عندنا", "Our order status")}>
                  <option value="">{t("— غير مربوطة —", "— unmapped —")}</option>
                  <option value="none">{t("بدون تغيير", "No change")}</option>
                  {schema.orderStatus.enumValues.map((st) => (
                    <option key={st} value={st}>
                      → {t(...STATUS_LABELS[st])}
                    </option>
                  ))}
                </select>
                <button className="btn-secondary">{t("حفظ", "Save")}</button>
              </ActionForm>
            ))}
          </div>
        )}
      </Card>

      <Card title={t("ربط المدن والأحياء (للطلبات القديمة)", "Link cities & neighbourhoods (older orders)")}>
        <p className="mb-3 text-xs text-neutral-500">
          {t(
            "«كل المدينة» هو الافتراضي لأي حي مش مربوط لحاله. عند الإرسال لازم منطقة + منطقة فرعية.",
            "“Whole city” is the default for any neighbourhood without its own link. Sending needs an area + sub-area.",
          )}
        </p>
        <form className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <input name="q" defaultValue={typeof sp.q === "string" ? sp.q : ""} placeholder={t("ابحث عن مدينة أو حي", "Search city or neighbourhood")} className="input max-w-xs" />
          <label className="flex items-center gap-1">
            <input type="checkbox" name="show" value="unlinked" defaultChecked={onlyUnlinked} />
            {t(`غير المربوط بس (${unlinkedCount})`, `Unlinked only (${unlinkedCount})`)}
          </label>
          <button className="btn-secondary">{t("عرض", "Show")}</button>
        </form>
        {!areas.length ? (
          <p className="text-sm text-amber-700">{t("اعمل مزامنة لمناطق بوسطة أول.", "Sync the Bosta areas first.")}</p>
        ) : !shown.length ? (
          <p className="text-sm text-neutral-500">{t("ما في نتائج.", "Nothing here.")}</p>
        ) : (
          <div>
            {shown.map((r) => (
              <LocationRow key={r.key} city={r.city} area={r.area} orders={r.n} areaId={r.areaId} subAreaId={r.subAreaId} areas={areas} subAreas={subAreas} />
            ))}
            {list.length > shown.length && (
              <p className="pt-3 text-xs text-neutral-500">{t(`في ${list.length - shown.length} كمان — استخدم البحث`, `${list.length - shown.length} more — use the search`)}</p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
