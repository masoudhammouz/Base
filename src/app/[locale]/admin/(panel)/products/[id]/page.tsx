import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { cloudinaryConfigured } from "@/lib/cloudinary";
import { getSettings } from "@/lib/settings";
import { variantLabel } from "@/lib/variants";
import { formatDate, formatPrice } from "@/lib/utils";
import { bestSale, getRunningSalesFresh } from "@/lib/sales";
import { Link } from "@/i18n/navigation";
import { Badge, Card, PageHeader } from "@/components/ui";
import { ConfirmForm, ActionForm } from "@/components/form";
import { ProductForm } from "../product-form";
import { ImagesUploader } from "../images-uploader";
import { ImagesManager } from "../images-manager";
import { ProductSizeChart } from "../product-size-chart";
import { addLongSleeveVersion, deleteProduct, deleteVariant, duplicateProduct, generateVariants, removeLongSleeveVersion, updateVariant } from "../actions";
import { loadSleeve, longSleeveStatus } from "@/lib/sleeve-db";

export default async function ProductEditPage({ params, searchParams }: PageProps<"/[locale]/admin/products/[id]">) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const s = await getSettings();

  const isNew = id === "new";
  const product = isNew
    ? null
    : await db.query.products.findFirst({
        where: eq(schema.products.id, Number(id)),
        with: {
          images: { orderBy: (i, { asc }) => [asc(i.sortOrder), asc(i.id)] },
          variants: {
            orderBy: (v, { asc }) => [asc(v.id)],
            with: { options: { with: { value: { with: { attribute: true } } } } },
          },
          collections: { columns: { collectionId: true } },
        },
      });
  if (!isNew && !product) notFound();

  const [categories, collections, attributes] = await Promise.all([
    db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder)),
    db
      .select({ id: schema.collections.id, nameAr: schema.collections.nameAr, nameEn: schema.collections.nameEn, isActive: schema.collections.isActive })
      .from(schema.collections)
      .orderBy(asc(schema.collections.sortOrder), asc(schema.collections.id)),
    db.query.attributes.findMany({
      orderBy: (a, { asc }) => [asc(a.sortOrder)],
      with: { values: { orderBy: (v, { asc }) => [asc(v.sortOrder)] } },
    }),
  ]);
  const colorAttr = attributes.find((a) => a.type === "color");
  // Which chart applies when the product has none of its own (category, else parent).
  const cat = product?.categoryId ? categories.find((c) => c.id === product.categoryId) : undefined;
  const parentCat = cat?.parentId ? categories.find((c) => c.id === cat.parentId) : undefined;
  const inheritedFrom = cat?.sizeChart?.rows?.length ? cat : parentCat?.sizeChart?.rows?.length ? parentCat : undefined;
  const productSizes = [...new Set((product?.variants ?? []).flatMap((v) => v.options.filter((o) => o.value.attribute.code === "size").map((o) => o.value.valueEn)))];
  // Is this product in a sale right now, and at what price?
  const running = product ? await getRunningSalesFresh() : [];
  const inSale = product ? bestSale(running, product.id, product.categoryId, Number(product.price)) : null;
  const inSaleRule = inSale ? running.find((r) => r.id === inSale.sale.id) : undefined;
  const usedValueIds = new Set(product?.variants.flatMap((v) => v.options.map((o) => o.attributeValueId)) ?? []);
  // Sleeve: «أضف نسخة كم طويل» / undo (lib/sleeve-db.ts).
  const sleeve = product ? await loadSleeve() : null;
  const longSleeve = product ? await longSleeveStatus(db, product.id, sleeve) : null;
  const longBlock = longSleeve?.stock ? "stock" : longSleeve?.orders ? "orders" : longSleeve?.purchases ? "purchases" : null;

  const errors: Record<string, [string, string]> = {
    "no-values": ["اختار مقاس أو لون واحد على الأقل", "Pick at least one size or color"],
    sku: ["الـ SKU مستخدم لمتغير ثاني", "SKU already used"],
    variant: ["بيانات المتغير غير صحيحة", "Invalid variant data"],
  };
  const err = errors[String(sp.error ?? "")];

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={product ? pick(product, "name", locale) : t("منتج جديد", "New product")}
        subtitle={
          product && (
            <Link href={`/products/${product.slug}`} target="_blank" className="link">
              {t("عرض بالمتجر ↗", "View in store ↗")}
            </Link>
          )
        }
        actions={
          product && (
            <>
              <ActionForm action={duplicateProduct}>
                <input type="hidden" name="id" value={product.id} />
                <input type="hidden" name="locale" value={locale} />
                <button className="btn-secondary">{t("نسخ المنتج", "Duplicate")}</button>
              </ActionForm>
              <ConfirmForm
                action={deleteProduct}
                confirmText={t("حذف المنتج؟ إذا إله مبيعات رح ينأرشف بدل الحذف.", "Delete product? If it has sales it will be archived instead.")}
              >
                <input type="hidden" name="id" value={product.id} />
                <input type="hidden" name="locale" value={locale} />
                <button className="btn-secondary text-red-600">{t("حذف", "Delete")}</button>
              </ConfirmForm>
            </>
          )
        }
      />
      {sp.created && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
          ✓ {t("انحفظ المنتج. هلأ ضيف المقاسات والألوان والصور تحت.", "Saved. Now add sizes, colors and images below.")}
        </p>
      )}
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t(err[0], err[1])}</p>}
      {product &&
        (inSale ? (
          <p className="rounded-lg bg-accent/10 p-3 text-sm">
            🏷️ {t("ضمن تخفيض شغّال الآن:", "In a running sale now:")}{" "}
            <Link href={`/admin/sales/${inSale.sale.id}`} className="link font-semibold">
              {pick(inSale.sale, "name", locale)}
            </Link>{" "}
            · {t("السعر", "Price")} <b>{formatPrice(inSale.price, s.currencyCode, locale)}</b> {t("بدل", "instead of")}{" "}
            <span className="line-through">{formatPrice(product.price, s.currencyCode, locale)}</span>
            {inSaleRule?.endsAt && <span className="text-neutral-500"> · {t("لحد", "until")} {formatDate(new Date(inSaleRule.endsAt), locale)}</span>}
          </p>
        ) : (
          <p className="rounded-lg bg-neutral-50 p-3 text-sm text-neutral-500">{t("مش ضمن أي تخفيض شغّال الآن.", "Not in any running sale right now.")}</p>
        ))}

      <ProductForm
        product={product ?? null}
        categories={categories.map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, parentId: c.parentId }))}
        collections={collections}
        collectionIds={product?.collections.map((c) => c.collectionId) ?? []}
      />

      {product && (
        <>
          <Card title={t("المقاسات والألوان (المتغيرات)", "Variants (sizes & colors)")}>
            <div id="variants" />
            {product.variants.length > 0 && sleeve && longSleeve && (
              <div data-sleeve-panel="" className="mb-4 space-y-3 rounded-xl border p-4">
                <p className="text-sm">
                  <span className="font-semibold">{t("الكم", "Sleeve")}: </span>
                  {longSleeve.count
                    ? t(`نص كم + كم طويل (${longSleeve.count} متغير كم طويل، مخزونها ${longSleeve.stock})`, `Short + long sleeve (${longSleeve.count} long-sleeve variants, stock ${longSleeve.stock})`)
                    : t("نص كم بس", "Short sleeve only")}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <ActionForm action={addLongSleeveVersion}>
                    <input type="hidden" name="productId" value={product.id} />
                    <input type="hidden" name="locale" value={locale} />
                    <button className="btn-secondary min-h-11">
                      {longSleeve.count ? t("كمّل الكم الطويل للمتغيرات الجديدة", "Add long sleeves for new variants") : t("أضف نسخة كم طويل", "Add long-sleeve version")}
                    </button>
                  </ActionForm>
                  {longSleeve.count > 0 &&
                    (longBlock ? (
                      <span className="text-xs text-neutral-500">
                        {longBlock === "stock"
                          ? t("ما بينشال الكم الطويل: فيه مخزون.", "Long sleeves can't be removed: they have stock.")
                          : longBlock === "orders"
                            ? t("ما بينشال الكم الطويل: إله طلبات.", "Long sleeves can't be removed: they have orders.")
                            : t("ما بينشال الكم الطويل: إله مشتريات.", "Long sleeves can't be removed: they have purchases.")}
                      </span>
                    ) : (
                      <ActionForm
                        action={removeLongSleeveVersion}
                        confirmText={t("شيل نسخة الكم الطويل؟", "Remove the long-sleeve version?")}
                        confirmLabel={t("تأكيد الإزالة؟", "Confirm remove?")}
                      >
                        <input type="hidden" name="productId" value={product.id} />
                        <input type="hidden" name="locale" value={locale} />
                        <button className="min-h-11 px-2 text-sm text-red-600 underline underline-offset-2">{t("تراجع: شيل الكم الطويل", "Undo: remove long sleeves")}</button>
                      </ActionForm>
                    ))}
                </div>
                <p className="text-xs text-neutral-500">
                  {t(
                    "بيعلّم كل المتغيرات «نص كم» وبيعمل نفس اللاعبين × المقاسات بكم طويل بمخزون 0. المنتج بدون كم طويل بينحسب نص كم.",
                    "Tags every variant «Short sleeve» and creates the same players × sizes in long sleeve with stock 0. A product without long sleeves counts as short sleeve.",
                  )}
                </p>
              </div>
            )}
            <ActionForm action={generateVariants} className="space-y-4 rounded-xl bg-neutral-50 p-4">
              <input type="hidden" name="productId" value={product.id} />
              <input type="hidden" name="locale" value={locale} />
              <p className="text-sm text-neutral-600">
                {t(
                  "اختار المقاسات والألوان، وكل التركيبات الناقصة رح تنعمل. التركيبات الموجودة ما بتتكرر.",
                  "Pick sizes and colors; every missing combination will be created. Existing ones are kept.",
                )}
              </p>
              {attributes.map((a) => (
                <div key={a.id}>
                  <p className="mb-2 text-sm font-medium">{pick(a, "name", locale)}</p>
                  <div className="flex flex-wrap gap-2">
                    {a.values.map((v) => (
                      <label key={v.id} className="flex cursor-pointer items-center gap-1.5 rounded-full border bg-white px-3 py-1 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                        <input type="checkbox" name="value" value={v.id} defaultChecked={usedValueIds.has(v.id)} className="size-3.5" />
                        {v.colorHex && <span className="size-3.5 rounded-full border" style={{ background: v.colorHex }} />}
                        {pick(v, "value", locale)}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-end gap-3">
                <label className="space-y-1 text-sm">
                  <span className="block font-medium">{t("كمية أولية لكل تركيبة جديدة", "Opening stock per new variant")}</span>
                  <input name="initialStock" type="number" min={0} defaultValue={0} className="input w-32" />
                </label>
                <button className="btn-primary">{t("إنشاء المتغيرات", "Create variants")}</button>
              </div>
            </ActionForm>

            {product.variants.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="text-xs text-neutral-500">
                    <tr>
                      <th className="p-2 text-start">{t("المتغير", "Variant")}</th>
                      <th className="p-2 text-start">SKU</th>
                      <th className="p-2 text-start">{t("سعر خاص", "Price override")}</th>
                      <th className="p-2 text-start">{t("تكلفة خاصة", "Cost override")}</th>
                      <th className="p-2 text-start">{t("المخزون", "Stock")}</th>
                      <th className="p-2 text-start">{t("فعّال", "Active")}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {product.variants.map((v) => {
                      const formId = `variant-${v.id}`;
                      return (
                        <tr key={v.id} className={v.isActive ? "" : "opacity-50"}>
                          <td className="p-2 font-medium">{variantLabel(v.options, locale) || "—"}</td>
                          <td className="p-2">
                            <input form={formId} name="sku" defaultValue={v.sku} dir="ltr" className="input w-40" />
                          </td>
                          <td className="p-2">
                            <input form={formId} name="price" defaultValue={v.price ?? ""} placeholder={product.price} className="input w-24" inputMode="decimal" />
                          </td>
                          <td className="p-2">
                            <input form={formId} name="costPrice" defaultValue={v.costPrice ?? ""} placeholder={product.costPrice ?? ""} className="input w-24" inputMode="decimal" />
                          </td>
                          <td className="p-2">
                            <Link href={`/admin/inventory/${v.id}`} className="link">
                              {v.stockQuantity === 0 ? <Badge color="red">0</Badge> : v.stockQuantity}
                            </Link>
                          </td>
                          <td className="p-2">
                            <input form={formId} type="checkbox" name="isActive" defaultChecked={v.isActive} className="size-4" />
                          </td>
                          <td className="p-2">
                            <div className="flex items-center gap-2">
                              <ActionForm id={formId} action={updateVariant}>
                                <input type="hidden" name="id" value={v.id} />
                                <input type="hidden" name="productId" value={product.id} />
                                <input type="hidden" name="locale" value={locale} />
                                <input type="hidden" name="barcode" value={v.barcode ?? ""} />
                                <button className="btn-secondary px-3 py-1">{t("حفظ", "Save")}</button>
                              </ActionForm>
                              <ConfirmForm action={deleteVariant} confirmText={t("حذف المتغير؟ إذا إله مبيعات رح يتعطّل بدل الحذف.", "Delete variant? If it has sales it will be deactivated.")}>
                                <input type="hidden" name="id" value={v.id} />
                                <input type="hidden" name="productId" value={product.id} />
                                <input type="hidden" name="locale" value={locale} />
                                <button className="px-2 text-red-600" aria-label="Delete">
                                  ×
                                </button>
                              </ConfirmForm>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-neutral-500">
                  {t("لتغيير الكمية: اكبس على رقم المخزون (كل تغيير بينسجل بالمخزن).", "To change stock, click the stock number (every change is logged).")}{" "}
                  {t("السعر الأساسي", "Base price")}: {formatPrice(product.price, s.currencyCode, locale)}
                </p>
              </div>
            )}
          </Card>

          <Card title={t("الصور", "Images")}>
            <ImagesUploader productId={product.id} canUpload={cloudinaryConfigured()} />
            <ImagesManager
              productId={product.id}
              images={product.images.map((im) => ({ id: im.id, url: im.url, attributeValueId: im.attributeValueId }))}
              colors={colorAttr ? colorAttr.values.map((c) => ({ id: c.id, label: pick(c, "value", locale) })) : null}
            />
          </Card>

          <Card title={t("جدول مقاسات خاص بالمنتج (اختياري)", "Product size chart (optional)")}>
            <ProductSizeChart
              productId={product.id}
              chart={product.sizeChart ?? null}
              inherited={inheritedFrom ? pick(inheritedFrom, "name", locale) : null}
              sizes={productSizes}
            />
          </Card>
        </>
      )}
    </div>
  );
}
