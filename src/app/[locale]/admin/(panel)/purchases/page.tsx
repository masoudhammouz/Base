import { desc, eq, sql } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { hasRole, requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { formatDate, formatPrice } from "@/lib/utils";
import { getSettings } from "@/lib/settings";
import { Link } from "@/i18n/navigation";
import { EmptyState, LinkButton, PageHeader, Table, Td } from "@/components/ui";

export default async function PurchasesPage({ params }: PageProps<"/[locale]/admin/purchases">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();

  const rows = await db
    .select({
      p: schema.purchases,
      supplier: schema.suppliers.name,
      units: sql<number>`(select coalesce(sum(quantity),0)::int from ${schema.purchaseItems} i where i.purchase_id = ${qcol(schema.purchases)})`,
    })
    .from(schema.purchases)
    .leftJoin(schema.suppliers, eq(schema.suppliers.id, schema.purchases.supplierId))
    .orderBy(desc(schema.purchases.purchasedAt), desc(schema.purchases.id))
    .limit(200);

  return (
    <div className="max-w-5xl">
      <PageHeader title={t("استلام بضاعة (فواتير الشراء)", "Purchases (goods received)")} actions={<LinkButton href="/admin/purchases/new">{t("+ استلام جديد", "+ New receipt")}</LinkButton>} />
      {rows.length === 0 ? (
        <EmptyState action={<LinkButton href="/admin/purchases/new">{t("سجّل أول استلام", "Record the first receipt")}</LinkButton>}>
          {t("لما توصلك بضاعة من المورد، سجّلها هون والكميات بتنضاف للمخزن.", "When goods arrive, record them here and stock is added.")}
        </EmptyState>
      ) : (
        <Table head={["#", t("التاريخ", "Date"), t("المورد", "Supplier"), t("المرجع", "Reference"), t("القطع", "Units"), hasRole(user, "admin") ? t("المجموع", "Total") : ""]}>
          {rows.map((r) => (
            <tr key={r.p.id} className="hover:bg-neutral-50">
              <Td>
                <Link href={`/admin/purchases/${r.p.id}`} className="link">
                  {r.p.id}
                </Link>
              </Td>
              <Td>{formatDate(r.p.purchasedAt, locale, false)}</Td>
              <Td>{r.supplier ?? "—"}</Td>
              <Td>{r.p.reference}</Td>
              <Td>{r.units}</Td>
              <Td>{hasRole(user, "admin") ? formatPrice(r.p.total, s.currencyCode, locale) : ""}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
