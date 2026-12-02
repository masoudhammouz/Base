import { asc, eq } from "drizzle-orm";
import type { ReactNode } from "react";
import { db, schema } from "@/db";
import { hasRole, type Role } from "@/lib/auth";
import { bostaEnabled } from "@/lib/bosta/client";
import { BOSTA_ERR_LOCATION, BOSTA_ERR_UNSAVED, BOSTA_SENDABLE_STATUS, bostaCodAmount, bostaLocationForOrder, bostaSendStuck } from "@/lib/bosta/orders";
import { tr } from "@/lib/t";
import { formatDate, formatPrice } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { ActionForm } from "@/components/form";
import { Card } from "@/components/ui";
import { refreshAllBostaAction, refreshBostaStatusAction } from "./actions";
import { SendToBostaForm } from "./pickers";

type Order = typeof schema.orders.$inferSelect;

/** Bosta box on the admin order page. Renders nothing unless Bosta is configured. */
export async function BostaOrderCard({ order, locale, role, currency }: { order: Order; locale: string; role: Role; currency: string }) {
  if (!bostaEnabled()) return null;
  const t = tr(locale);
  const isAdmin = hasRole({ role }, "admin");
  // "Sending…" for over 2 minutes: the send was cut off; allow a retry (after checking Bosta).
  const stuck = bostaSendStuck(order);

  let body: ReactNode;
  if (order.bostaOrderId) {
    body = (
      <div className="space-y-2 text-sm">
        <p>
          {t("رقم بوسطة", "Bosta ID")}: <b dir="ltr">{order.bostaOrderId}</b>
          {order.bostaSequence && (
            <>
              {" "}
              · {t("التسلسل", "Sequence")}: <b dir="ltr">{order.bostaSequence}</b>
            </>
          )}
        </p>
        <p>
          {t("الحالة", "Status")}: <b dir="ltr">{order.bostaStatus ?? "—"}</b>
          {order.bostaStatusAt && <span className="text-xs text-neutral-500"> · {formatDate(order.bostaStatusAt, locale)}</span>}
        </p>
        <ActionForm action={refreshBostaStatusAction} successText={t("تحدّثت الحالة", "Status updated")}>
          <input type="hidden" name="id" value={order.id} />
          <input type="hidden" name="locale" value={locale} />
          <button className="btn-secondary w-full">{t("تحديث الحالة", "Refresh status")}</button>
        </ActionForm>
      </div>
    );
  } else if (order.bostaSentAt && order.bostaError?.startsWith(BOSTA_ERR_UNSAVED)) {
    // Bosta created it, but its answer wasn't saved here: no resend (it would duplicate).
    const bostaId = order.bostaError.slice(BOSTA_ERR_UNSAVED.length);
    body = (
      <p role="alert" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
        ⚠{" "}
        {t(
          "الطلب انبعت لبوسطة، بس ما انحفظ ردّها عندنا. تحقق من لوحة بوسطة (المرجع = رقم الطلب) وما تبعته مرة تانية.",
          "Sent to Bosta, but its answer wasn't saved here. Check the Bosta panel (reference = order number) and don't send it again.",
        )}
        {bostaId && (
          <>
            {" "}
            {t("رقم بوسطة", "Bosta ID")}: <b dir="ltr">{bostaId}</b>
          </>
        )}
      </p>
    );
  } else if (order.bostaSentAt && !stuck) {
    body = <p className="text-sm text-amber-700">{t("جارٍ الإرسال لبوسطة… حدّث الصفحة بعد شوي.", "Sending to Bosta… reload in a moment.")}</p>;
  } else if (order.status !== BOSTA_SENDABLE_STATUS) {
    body = <p className="text-sm text-neutral-500">{t("بتقدر تبعته لبوسطة لما يكون الطلب «مؤكد».", "You can send it to Bosta once the order is “Confirmed”.")}</p>;
  } else {
    const [areas, subAreas, loc] = await Promise.all([
      db.select({ id: schema.bostaAreas.bostaId, name: schema.bostaAreas.name, code: schema.bostaAreas.code }).from(schema.bostaAreas).where(eq(schema.bostaAreas.active, true)).orderBy(asc(schema.bostaAreas.name)),
      db
        .select({ id: schema.bostaSubAreas.bostaId, areaId: schema.bostaSubAreas.areaBostaId, name: schema.bostaSubAreas.name, code: schema.bostaSubAreas.code })
        .from(schema.bostaSubAreas)
        .where(eq(schema.bostaSubAreas.active, true))
        .orderBy(asc(schema.bostaSubAreas.name)),
      bostaLocationForOrder(order),
    ]);
    const err = order.bostaError;
    body = (
      <div className="space-y-2">
        {stuck && (
          <p role="alert" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
            ⚠ {t("الإرسال لبوسطة ما كمل", "The send to Bosta didn't finish")}
            {order.bostaSentAt && <> ({formatDate(order.bostaSentAt, locale)})</>}.{" "}
            {t(
              "افحص لوحة بوسطة أولاً (المرجع = رقم الطلب)، يمكن الطلب وصل. إذا مش موجود، أعد المحاولة.",
              "Check the Bosta panel first (reference = order number), the order may have arrived. If it isn't there, retry.",
            )}
          </p>
        )}
        {err && !stuck && (
          <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700">
            ⚠ {t("فشل الإرسال التلقائي لبوسطة", "Automatic send to Bosta failed")}
            {order.bostaErrorAt && <> ({formatDate(order.bostaErrorAt, locale)})</>}:{" "}
            {err === BOSTA_ERR_LOCATION
              ? t("العنوان مش مربوط بمنطقة بوسطة — اختارها تحت.", "The address isn't linked to a Bosta area — choose it below.")
              : err.startsWith("no_answer:")
                ? t("ما وصل رد من بوسطة. افحص لوحة بوسطة (المرجع = رقم الطلب) قبل إعادة المحاولة.", "No answer from Bosta. Check the Bosta panel (reference = order number) before retrying.")
                : <span dir="auto">{err}</span>}
          </p>
        )}
        {(!loc.areaId || !loc.subAreaId) && (
          <p className="text-xs text-amber-700">
            {t("المدينة/الحي مش مربوطين ببوسطة — اختار المنطقة والمنطقة الفرعية.", "This city / neighbourhood isn't linked to Bosta — choose the area and sub-area.")}
            {isAdmin && (
              <>
                {" "}
                <Link href="/admin/bosta" className="underline">
                  {t("شاشة الربط", "Linking screen")}
                </Link>
              </>
            )}
          </p>
        )}
        <SendToBostaForm
          orderId={order.id}
          city={order.city ?? ""}
          area={order.area ?? ""}
          areaId={loc.areaId}
          subAreaId={loc.subAreaId}
          areas={areas}
          subAreas={subAreas}
          canRemember={isAdmin && !order.bostaSubAreaId}
          costLabel={formatPrice(bostaCodAmount(order), currency, locale)}
          retry={!!err || stuck}
        />
      </div>
    );
  }

  return <Card title={t("بوسطة", "Bosta")}>{body}</Card>;
}

/** "Refresh Bosta statuses" for the orders list header. Renders nothing unless Bosta is configured. */
export function BostaRefreshAllButton({ locale }: { locale: string }) {
  if (!bostaEnabled()) return null;
  const t = tr(locale);
  return (
    <ActionForm action={refreshAllBostaAction} successText={t("تحدّثت الحالات", "Statuses updated")}>
      <input type="hidden" name="locale" value={locale} />
      <button className="btn-secondary">{t("تحديث حالات بوسطة", "Refresh Bosta statuses")}</button>
    </ActionForm>
  );
}

/** "Bosta" link for the shipping zones header (admin page). Renders nothing unless Bosta is configured. */
export function BostaLink({ locale }: { locale: string }) {
  if (!bostaEnabled()) return null;
  return (
    <Link href="/admin/bosta" className="btn-secondary">
      {tr(locale)("ربط بوسطة", "Bosta delivery")}
    </Link>
  );
}
