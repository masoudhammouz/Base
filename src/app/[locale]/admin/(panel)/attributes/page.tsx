import { setRequestLocale } from "next-intl/server";
import { db } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { Card, PageHeader } from "@/components/ui";
import { ConfirmForm, ActionForm } from "@/components/form";
import { addAttribute, deleteAttributeValue, saveAttributeValue } from "./actions";

export default async function AttributesPage({ params, searchParams }: PageProps<"/[locale]/admin/attributes">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);

  const attributes = await db.query.attributes.findMany({
    orderBy: (a, { asc }) => [asc(a.sortOrder), asc(a.id)],
    with: { values: { orderBy: (v, { asc }) => [asc(v.sortOrder), asc(v.id)] } },
  });

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={t("المقاسات والألوان", "Sizes & colors")}
        subtitle={t("هاي الخيارات اللي بتختار منها لما تعمل متغيرات المنتج.", "Options you pick from when creating product variants.")}
      />
      {sp.error === "in-use" && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {t("هاي القيمة مستخدمة بمنتجات، ما بنقدر نحذفها.", "This value is used by products and can't be deleted.")}
        </p>
      )}
      {sp.error === "invalid" && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("بيانات غير صحيحة", "Invalid data")}</p>}

      {attributes.map((a) => (
        <Card key={a.id} title={`${pick(a, "name", locale)} (${a.values.length})`}>
          <div className="space-y-2">
            {a.values.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center gap-2">
                <ActionForm action={saveAttributeValue} className="flex flex-1 flex-wrap items-center gap-2">
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={v.id} />
                  <input type="hidden" name="attributeId" value={a.id} />
                  {a.type === "color" && <input type="color" name="colorHex" defaultValue={v.colorHex ?? "#000000"} className="h-9 w-10 rounded border" />}
                  <input name="valueAr" defaultValue={v.valueAr} dir="rtl" className="input w-32" aria-label="Arabic" />
                  <input name="valueEn" defaultValue={v.valueEn} dir="ltr" className="input w-32" aria-label="English" />
                  <input name="sortOrder" type="number" defaultValue={v.sortOrder} className="input w-20" aria-label="Order" />
                  <button className="btn-secondary">{t("حفظ", "Save")}</button>
                </ActionForm>
                <ConfirmForm action={deleteAttributeValue} confirmText={t("حذف القيمة؟", "Delete value?")}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={v.id} />
                  <button className="px-2 text-red-600" aria-label="Delete">
                    ×
                  </button>
                </ConfirmForm>
              </div>
            ))}
            <ActionForm action={saveAttributeValue} className="flex flex-wrap items-center gap-2 border-t pt-3">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="attributeId" value={a.id} />
              {a.type === "color" && <input type="color" name="colorHex" defaultValue="#000000" className="h-9 w-10 rounded border" />}
              <input name="valueAr" placeholder={t("بالعربي", "Arabic")} dir="rtl" className="input w-32" required />
              <input name="valueEn" placeholder={t("بالإنجليزي", "English")} dir="ltr" className="input w-32" required />
              <input name="sortOrder" type="number" defaultValue={a.values.length} className="input w-20" />
              <button className="btn-primary">{t("+ إضافة", "+ Add")}</button>
            </ActionForm>
          </div>
        </Card>
      ))}

      <Card title={t("خاصية جديدة", "New attribute")}>
        <ActionForm action={addAttribute} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="locale" value={locale} />
          <input name="nameAr" placeholder={t("مثلاً: الخامة", "e.g. Material (Arabic)")} dir="rtl" className="input w-40" required />
          <input name="nameEn" placeholder="Material" dir="ltr" className="input w-40" required />
          <select name="type" className="input w-32">
            <option value="select">{t("قائمة", "List")}</option>
            <option value="color">{t("لون", "Color")}</option>
          </select>
          <button className="btn-primary">{t("إضافة", "Add")}</button>
        </ActionForm>
      </Card>
    </div>
  );
}
