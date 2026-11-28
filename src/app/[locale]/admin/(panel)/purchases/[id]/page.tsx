import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { hasRole, requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { variantLabel } from "@/lib/variants";
import { formatDate, formatPrice } from "@/lib/utils";
import { getSettings } from "@/lib/settings";
import { PageHeader, Table, Td } from "@/components/ui";
import { PurchaseForm } from "../purchase-form";
import { PrintButton } from "@/components/print-button";

export default async function PurchasePage({ params }: PageProps<"/[locale]/admin/purchases/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const user = await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();

  if (id === "new") {
    const suppliers = await db.select({ id: schema.suppliers.id, name: schema.suppliers.name }).from(schema.suppliers).orderBy(desc(schema.suppliers.createdAt));
    return (
      <div className="max-w-5xl">
        <PageHeader title={t("استلام بضاعة جديدة", "New goods receipt")} />
        <PurchaseForm suppliers={suppliers} />
      </div>
    );
  }

  const purchase = await db.query.purchases.findFirst({
    where: eq(schema.purchases.id, Number(id)),
    with: {
      supplier: true,
      items: { with: { variant: { with: { product: true, options: { with: { value: { with: { attribute: true } } } } } } } },
    },
  });
  if (!purchase) notFound();
  const showCost = hasRole(user, "admin");

  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title={`${t("استلام", "Receipt")} #${purchase.id}`}
        subtitle={`${formatDate(purchase.purchasedAt, locale, false)} · ${purchase.supplier?.name ?? "—"} ${purchase.reference ? `· ${purchase.reference}` : ""}`}
        actions={<PrintButton />}
      />
      <Table head={[t("المنتج", "Product"), t("المتغير", "Variant"), t("الكمية", "Qty"), showCost ? t("التكلفة", "Unit cost") : "", showCost ? t("المجموع", "Total") : ""]}>
        {purchase.items.map((i) => (
          <tr key={i.id}>
            <Td>{pick(i.variant.product, "name", locale)}</Td>
            <Td>{variantLabel(i.variant.options, locale)}</Td>
            <Td>{i.quantity}</Td>
            <Td>{showCost ? formatPrice(i.unitCost, s.currencyCode, locale) : ""}</Td>
            <Td>{showCost ? formatPrice(Number(i.unitCost) * i.quantity, s.currencyCode, locale) : ""}</Td>
          </tr>
        ))}
      </Table>
      {showCost && (
        <p className="text-end text-lg font-bold">
          {t("المجموع", "Total")}: {formatPrice(purchase.total, s.currencyCode, locale)}
        </p>
      )}
      {purchase.note && <p className="text-sm text-neutral-600">{purchase.note}</p>}
    </div>
  );
}
