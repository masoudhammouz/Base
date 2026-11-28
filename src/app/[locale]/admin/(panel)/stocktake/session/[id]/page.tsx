import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { hasRole, requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { getSettings } from "@/lib/settings";
import { formatDate, formatPrice } from "@/lib/utils";
import { sessionSummary } from "@/lib/stocktake";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState, PageHeader, Stat, Table, Td } from "@/components/ui";

export default async function StocktakeSummaryPage({ params }: PageProps<"/[locale]/admin/stocktake/session/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const user = await requirePageUser(locale, "staff");
  const t = tr(locale);
  const canSeeCost = hasRole(user, "admin");
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid <= 0) notFound();

  const session = await db.query.stocktakeSessions.findFirst({
    where: eq(schema.stocktakeSessions.id, sid),
    with: { user: { columns: { name: true } } },
  });
  if (!session) notFound();
  const [summary, s, [{ checked }]] = await Promise.all([
    sessionSummary(sid),
    getSettings(),
    db
      .select({ checked: sql<number>`count(*)::int` })
      .from(schema.stocktakeProductChecks)
      .where(eq(schema.stocktakeProductChecks.sessionId, sid)),
  ]);
  const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={session.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge color={session.status === "open" ? "green" : "gray"}>{session.status === "open" ? t("مفتوح", "Open") : t("مسكّر", "Closed")}</Badge>
            {formatDate(session.startedAt, locale)}
            {session.closedAt && ` → ${formatDate(session.closedAt, locale)}`}
            {session.user && ` · ${session.user.name}`}
          </span>
        }
        actions={
          <>
            {session.status === "open" && (
              <Link href="/admin/stocktake" className="btn-primary">
                {t("كمّل الجرد", "Continue counting")}
              </Link>
            )}
            <a href={`/api/admin/export?type=stocktake&session=${sid}`} className="btn-secondary">
              {t("تصدير CSV", "Export CSV")}
            </a>
          </>
        }
      />
      {session.note && <p className="rounded-xl border bg-white p-3 text-sm">{session.note}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("منتجات انعدّت", "Products counted")} value={checked} />
        <Stat label={t("قطع زادت", "Pieces added")} value={<span className="text-green-700">+{summary.added}</span>} />
        <Stat label={t("قطع نقصت", "Pieces removed")} value={<span className="text-red-600">−{summary.removed}</span>} />
        {canSeeCost && (
          <Stat
            label={t("فرق القيمة (بالتكلفة)", "Value difference (at cost)")}
            value={<span dir="ltr">{summary.value > 0 ? "+" : ""}{formatPrice(summary.value, s.currencyCode, locale)}</span>}
          />
        )}
      </div>

      {summary.rows.length === 0 ? (
        <EmptyState>{t("ما في تغييرات بهالجرد", "No changes in this stocktake")}</EmptyState>
      ) : (
        <Table
          head={[
            t("المنتج", "Product"),
            t("المتغير", "Variant"),
            "SKU",
            t("الفرق", "Change"),
            t("الكمية الآن", "Stock now"),
            ...(canSeeCost ? [t("فرق القيمة", "Value diff")] : []),
          ]}
        >
          {summary.rows.map((r) => (
            <tr key={r.variantId} className={r.net === 0 ? "text-neutral-400" : ""}>
              <Td className="font-medium">{t(r.nameAr, r.nameEn)}</Td>
              <Td>{t(r.labelAr ?? "", r.labelEn ?? "")}</Td>
              <Td>
                <span dir="ltr" className="text-xs">{r.sku}</span>
              </Td>
              <Td className={`font-bold ${r.net > 0 ? "text-green-700" : r.net < 0 ? "text-red-600" : ""}`}>
                <span dir="ltr">{signed(r.net)}</span>
              </Td>
              <Td>{r.stock}</Td>
              {canSeeCost && (
                <Td>
                  <span dir="ltr">{r.cost ? formatPrice(r.net * Number(r.cost), s.currencyCode, locale) : "—"}</span>
                </Td>
              )}
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
