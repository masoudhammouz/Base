import { notFound } from "next/navigation";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { cloudinaryConfigured } from "@/lib/cloudinary";
import { PageHeader } from "@/components/ui";
import { ConfirmForm } from "@/components/form";
import { CategoryForm } from "../category-form";
import { deleteCategory } from "../actions";

export default async function CategoryEditPage({ params, searchParams }: PageProps<"/[locale]/admin/categories/[id]">) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);

  const isNew = id === "new";
  const category = isNew ? null : await db.query.categories.findFirst({ where: eq(schema.categories.id, Number(id)) });
  if (!isNew && !category) notFound();

  const parents = await db
    .select({ id: schema.categories.id, nameAr: schema.categories.nameAr, nameEn: schema.categories.nameEn })
    .from(schema.categories)
    .where(category ? and(isNull(schema.categories.parentId), ne(schema.categories.id, category.id)) : isNull(schema.categories.parentId))
    .orderBy(asc(schema.categories.sortOrder));

  // Sizes defined in the Size attribute → quick-fill rows of the chart.
  const sizeAttr = await db.query.attributes.findFirst({
    where: eq(schema.attributes.code, "size"),
    with: { values: { orderBy: (v, { asc }) => [asc(v.sortOrder)] } },
  });

  return (
    <div className="max-w-4xl">
      <PageHeader
        title={isNew ? t("تصنيف جديد", "New category") : t("تعديل التصنيف", "Edit category")}
        actions={
          category && (
            <ConfirmForm action={deleteCategory} confirmText={t("متأكد بدك تحذف التصنيف؟", "Delete this category?")}>
              <input type="hidden" name="id" value={category.id} />
              <input type="hidden" name="locale" value={locale} />
              <button className="btn-secondary text-red-600">{t("حذف", "Delete")}</button>
            </ConfirmForm>
          )
        }
      />
      {sp.error === "has-products" && (
        <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {t("ما بنقدر نحذف تصنيف فيه منتجات. انقل المنتجات أو اخفِ التصنيف.", "Can't delete a category with products. Move them or hide it.")}
        </p>
      )}
      {sp.saved && <p className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">✓ {t("تم الحفظ", "Saved")}</p>}
      <CategoryForm
        category={category ?? null}
        parents={parents}
        sizes={sizeAttr?.values.map((v) => v.valueEn) ?? []}
        canUpload={cloudinaryConfigured()}
      />
    </div>
  );
}
