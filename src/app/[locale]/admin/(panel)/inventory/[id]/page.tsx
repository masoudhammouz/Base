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
import { Link } from "@/i18n/navigation";
import { Badge, Card, PageHeader, Table, Td } from "@/components/ui";
import { AdjustForm } from "./adjust-form";

const TYPES: Record<string, [string, string, "green" | "red" | "blue" | "amber" | "gray"]> = {
  purchase: ["شراء", "Purchase", "green"],
  sale: ["بيع", "Sale", "blue"],
  return: ["إرجاع", "Return", "amber"],
  cancel: ["إلغاء", "Cancel", "amber"],
  adjustment: ["تعديل", "Adjustment", "gray"],
};

export default async function VariantStockPage({ params }: PageProps<"/[locale]/admin/inventory/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const user = await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();

  const variant = await db.query.productVariants.findFirst({
    where: eq(schema.productVariants.id, Number(id)),
    with: { product: true, options: { with: { value: { with: { attribute: true } } } } },
  });
  if (!variant) notFound();

  const movements = await db.query.stockMovements.findMany({
    where: eq(schema.stockMovements.variantId, variant.id),
    orderBy: [desc(schema.stockMovements.createdAt), desc(schema.stockMovements.id)],
    limit: 200,
    with: { user: { columns: { name: true } }, order: { columns: { id: true, orderNumber: true } }, supplier: { columns: { name: true } } },
  });

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={`${pick(variant.product, "name", locale)} — ${variantLabel(variant.options, locale)}`}
        subtitle={
          <span dir="ltr">
            {variant.sku}
            {hasRole(user, "admin") && (
              <>
                {" · "}
                <Link href={`/admin/products/${variant.productId}`} className="link">
                  {t("صفحة المنتج", "Product page")}
                </Link>
              </>
            )}
          </span>
        }
      />

      <div className="grid gap-6 md:grid-cols-[1fr_2fr]">
        <Card title={t("الكمية الحالية", "Current stock")}>
          <p className="mb-4 text-4xl font-bold">{variant.stockQuantity}</p>
          <AdjustForm variantId={variant.id} current={variant.stockQuantity} />
        </Card>

        <div>
          <h2 className="mb-3 font-semibold">{t("سجل الحركات", "Movement history")}</h2>
          <Table head={[t("التاريخ", "Date"), t("النوع", "Type"), t("الكمية", "Qty"), t("بعدها", "After"), t("التفاصيل", "Details")]}>
            {movements.map((m) => {
              const [ar, en, color] = TYPES[m.type];
              return (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap text-xs text-neutral-500">{formatDate(m.createdAt, locale)}</Td>
                  <Td>
                    <Badge color={color}>{t(ar, en)}</Badge>
                  </Td>
                  <Td className={m.quantity > 0 ? "text-green-700" : "text-red-600"}>
                    <span dir="ltr">{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</span>
                  </Td>
                  <Td>{m.stockAfter}</Td>
                  <Td className="text-xs text-neutral-600">
                    {m.order && (
                      <Link href={`/admin/orders/${m.order.id}`} className="link">
                        #{m.order.orderNumber}
                      </Link>
                    )}{" "}
                    {m.supplier?.name} {m.note}
                    {m.unitCost && hasRole(user, "admin") ? ` · ${formatPrice(m.unitCost, s.currencyCode, locale)}` : ""}
                    {m.user && <span className="text-neutral-400"> · {m.user.name}</span>}
                  </Td>
                </tr>
              );
            })}
          </Table>
        </div>
      </div>
    </div>
  );
}
