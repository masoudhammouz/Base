import { desc } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { SALE_STATUS, saleStatus } from "@/lib/sale-status";
import { pick } from "@/lib/localized";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { formatDate, formatPrice } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { ConfirmForm, ActionForm } from "@/components/form";
import { deleteSale, duplicateSale, toggleSale } from "./actions";

export default async function SalesPage({ params, searchParams }: PageProps<"/[locale]/admin/sales">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const s = await getSettings();
  const [sales, cats, cols, prods] = await Promise.all([
    db.select().from(schema.sales).orderBy(desc(schema.sales.createdAt)),
    db.select({ id: schema.categories.id, nameAr: schema.categories.nameAr, nameEn: schema.categories.nameEn }).from(schema.categories),
    db.select({ id: schema.collections.id, nameAr: schema.collections.nameAr, nameEn: schema.collections.nameEn }).from(schema.collections),
    db.select({ id: schema.products.id, nameAr: schema.products.nameAr, nameEn: schema.products.nameEn }).from(schema.products),
  ]);
  const names = (list: { id: number; nameAr: string; nameEn: string }[]) => new Map(list.map((x) => [x.id, pick(x, "name", locale)]));
  const catName = names(cats);
  const colName = names(cols);
  const prodName = names(prods);
  /** «موسم 24/25 · نسخة لاعب»: filters joined by « · », choices inside one filter by «، ». */
  const scopeSummary = (sale: (typeof sales)[number]) => {
    const parts: string[] = [];
    const join = (ids: number[], m: Map<number, string>) => ids.map((id) => m.get(id) ?? `#${id}`).join(locale === "ar" ? "، " : ", ");
    if (sale.collectionIds.length) parts.push(join(sale.collectionIds, colName));
    if (sale.categoryIds.length) parts.push(join(sale.categoryIds, catName));
    if (sale.productIds.length)
      parts.push(sale.productIds.length === 1 ? join(sale.productIds, prodName) : t(`${sale.productIds.length} منتجات`, `${sale.productIds.length} products`));
    if (!parts.length) parts.push(t("كل المتجر", "Whole store"));
    if (sale.sleeve === "long") parts.push(t("كم طويل", "Long sleeve"));
    if (sale.sleeve === "short") parts.push(t("نص كم", "Short sleeve"));
    return parts.join(" · ");
  };
  const now = new Date();

  const flash = sp.saved ? t("انحفظ التخفيض", "Sale saved") : sp.duplicated ? t("انعملت نسخة (متوقفة لحد ما تشغّلها)", "Copied (off until you switch it on)") : sp.deleted ? t("انحذف التخفيض", "Sale deleted") : null;

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={t("التخفيضات", "Sales")}
        subtitle={t("خصم تلقائي على الأسعار بدون كوبون. إذا منتج داخل بأكثر من تخفيض، بياخذ الأكبر بس.", "Automatic price discounts, no code needed. A product in several sales gets only the biggest one.")}
        actions={<LinkButton href="/admin/sales/new">{t("تخفيض جديد", "New sale")}</LinkButton>}
      />
      {flash && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">✓ {flash}</p>}

      {sales.length === 0 ? (
        <EmptyState action={<LinkButton href="/admin/sales/new">{t("اعمل أول تخفيض", "Create your first sale")}</LinkButton>}>
          {t("ما في تخفيضات لسا.", "No sales yet.")}
        </EmptyState>
      ) : (
        <Table head={[t("الاسم", "Name"), t("الخصم", "Discount"), t("يشمل", "Covers"), t("الفترة", "Period"), t("الحالة", "Status"), ""]}>
          {sales.map((sale) => {
            const st = SALE_STATUS[saleStatus(sale, now)];
            return (
              <tr key={sale.id}>
                <Td>
                  <Link href={`/admin/sales/${sale.id}`} className="font-medium hover:underline">
                    {pick(sale, "name", locale)}
                  </Link>
                </Td>
                <Td className="font-semibold">{sale.type === "percent" ? `${Number(sale.value)}%` : formatPrice(sale.value, s.currencyCode, locale)}</Td>
                <Td className="text-sm">
                  {scopeSummary(sale)}
                  {sale.excludedProductIds.length > 0 && (
                    <span className="block text-xs text-neutral-500">{t(`ما عدا ${sale.excludedProductIds.length}`, `except ${sale.excludedProductIds.length}`)}</span>
                  )}
                </Td>
                <Td className="text-xs">
                  {formatDate(sale.startsAt, locale)}
                  <span className="block text-neutral-500">→ {sale.endsAt ? formatDate(sale.endsAt, locale) : t("لحد ما توقفه", "until switched off")}</span>
                </Td>
                <Td>
                  <Badge color={st.color}>{t(st.ar, st.en)}</Badge>
                </Td>
                <Td>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link href={`/admin/sales/${sale.id}`} className="link">
                      {t("تعديل", "Edit")}
                    </Link>
                    <ActionForm action={toggleSale}>
                      <input type="hidden" name="id" value={sale.id} />
                      <input type="hidden" name="locale" value={locale} />
                      <button className="link">{sale.isActive ? t("إيقاف", "Turn off") : t("تشغيل", "Turn on")}</button>
                    </ActionForm>
                    <ActionForm action={duplicateSale}>
                      <input type="hidden" name="id" value={sale.id} />
                      <input type="hidden" name="locale" value={locale} />
                      <button className="link">{t("نسخ", "Duplicate")}</button>
                    </ActionForm>
                    <ConfirmForm action={deleteSale} confirmText={t("حذف التخفيض؟ الطلبات القديمة ما بتتأثر.", "Delete this sale? Past orders are not affected.")}>
                      <input type="hidden" name="id" value={sale.id} />
                      <input type="hidden" name="locale" value={locale} />
                      <button className="text-red-600 hover:underline">{t("حذف", "Delete")}</button>
                    </ConfirmForm>
                  </div>
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}
