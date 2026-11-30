import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { cloudinaryConfigured } from "@/lib/cloudinary";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/ui";
import { ConfirmForm } from "@/components/form";
import { CollectionForm } from "../collection-form";
import { deleteCollection } from "../actions";

export default async function CollectionEditPage({ params, searchParams }: PageProps<"/[locale]/admin/collections/[id]">) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);

  const isNew = id === "new";
  const collection = isNew ? null : await db.query.collections.findFirst({ where: eq(schema.collections.id, Number(id) || 0) });
  if (!isNew && !collection) notFound();

  return (
    <div className="max-w-4xl">
      <PageHeader
        title={isNew ? t("مجموعة جديدة", "New collection") : t("تعديل المجموعة", "Edit collection")}
        subtitle={
          collection && (
            <Link href={`/admin/products?collection=${collection.id}`} className="underline">
              {t("منتجات هالمجموعة", "Products in this collection")}
            </Link>
          )
        }
        actions={
          collection && (
            <ConfirmForm action={deleteCollection} confirmText={t("حذف المجموعة؟ المنتجات ما بتنحذف، بس بتطلع منها.", "Delete this collection? Products are kept, only removed from it.")}>
              <input type="hidden" name="id" value={collection.id} />
              <input type="hidden" name="locale" value={locale} />
              <button className="btn-secondary text-red-600">{t("حذف", "Delete")}</button>
            </ConfirmForm>
          )
        }
      />
      {sp.saved && <p className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">✓ {t("تم الحفظ. هلأ ضيف منتجات من صفحة المنتجات أو من صفحة كل منتج.", "Saved. Now add products from the products list or each product's page.")}</p>}
      <CollectionForm collection={collection ?? null} canUpload={cloudinaryConfigured()} />
    </div>
  );
}
