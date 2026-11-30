import { notFound } from "next/navigation";
import { asc, eq, ne } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { pick } from "@/lib/localized";
import { getSettings } from "@/lib/settings";
import { SALE_STATUS, saleStatus } from "@/lib/sale-status";
import { tr } from "@/lib/t";
import { toLocalInput } from "@/lib/tz";
import { Badge, PageHeader } from "@/components/ui";
import { loadSleeve } from "@/lib/sleeve-db";
import { SaleForm } from "../sale-form";

export default async function SaleEditPage({ params }: PageProps<"/[locale]/admin/sales/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);

  const isNew = id === "new";
  const sale = isNew || !/^\d+$/.test(id) ? null : await db.query.sales.findFirst({ where: eq(schema.sales.id, Number(id)) });
  if (!isNew && !sale) notFound();

  const [s, categories, collections, products, sleeve] = await Promise.all([
    getSettings(),
    db
      .select({ id: schema.categories.id, nameAr: schema.categories.nameAr, nameEn: schema.categories.nameEn, parentId: schema.categories.parentId })
      .from(schema.categories)
      .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id)),
    db
      .select({ id: schema.collections.id, nameAr: schema.collections.nameAr, nameEn: schema.collections.nameEn, isActive: schema.collections.isActive })
      .from(schema.collections)
      .orderBy(asc(schema.collections.sortOrder), asc(schema.collections.id)),
    db
      .select({ id: schema.products.id, nameAr: schema.products.nameAr, nameEn: schema.products.nameEn, status: schema.products.status, price: schema.products.price })
      .from(schema.products)
      .where(ne(schema.products.status, "archived"))
      .orderBy(asc(schema.products.nameEn)),
    loadSleeve(),
  ]);
  const st = sale ? SALE_STATUS[saleStatus(sale)] : null;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={sale ? pick(sale, "name", locale) : t("تخفيض جديد", "New sale")}
        subtitle={st && <Badge color={st.color}>{t(st.ar, st.en)}</Badge>}
      />
      <SaleForm
        currency={s.currencyCode}
        defaultStart={toLocalInput(new Date())}
        categories={categories}
        collections={collections}
        products={products}
        hasSleeve={!!sleeve}
        sale={
          sale
            ? {
                id: sale.id,
                nameAr: sale.nameAr,
                nameEn: sale.nameEn,
                type: sale.type,
                value: sale.value,
                startsAt: toLocalInput(sale.startsAt),
                endsAt: toLocalInput(sale.endsAt),
                isActive: sale.isActive,
                categoryIds: sale.categoryIds,
                collectionIds: sale.collectionIds,
                productIds: sale.productIds,
                sleeve: sale.sleeve === "short" || sale.sleeve === "long" ? sale.sleeve : "",
                excludedProductIds: sale.excludedProductIds,
                badgeAr: sale.badgeAr ?? "",
                badgeEn: sale.badgeEn ?? "",
              }
            : null
        }
      />
    </div>
  );
}
