import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { requirePageUser, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { tr } from "@/lib/t";
import { formatDate, formDataObject } from "@/lib/utils";
import { ActionForm } from "@/components/form";
import { Badge, Card, PageHeader, Table, Td } from "@/components/ui";

const CouponSchema = z.object({
  id: z.string().optional(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .transform((v) => v.toUpperCase().replace(/\s+/g, "")),
  type: z.enum(["percent", "fixed", "free_shipping"]),
  value: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0"),
  minOrderTotal: z.string().refine((v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v)),
  maxUses: z.string().refine((v) => v === "" || /^\d+$/.test(v)),
  maxUsesPerPhone: z.string().refine((v) => v === "" || /^[1-9]\d{0,5}$/.test(v)),
  startsAt: z.string(),
  expiresAt: z.string(),
  isActive: z.string().optional(),
  excludeSaleItems: z.string().optional(),
  locale: z.string(),
});

async function saveCoupon(fd: FormData) {
  "use server";
  const me = await requireUser("admin");
  const d = CouponSchema.safeParse(formDataObject(fd));
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  if (!d.success) redirect(`/${locale}/admin/coupons?error=invalid`);
  const v = d.data;
  if (v.type === "percent" && Number(v.value) > 100) redirect(`/${locale}/admin/coupons?error=invalid`);
  const values = {
    code: v.code,
    type: v.type,
    value: v.type === "free_shipping" ? "0" : v.value,
    minOrderTotal: v.minOrderTotal || null,
    maxUses: v.maxUses ? Number(v.maxUses) : null,
    maxUsesPerPhone: v.maxUsesPerPhone ? Number(v.maxUsesPerPhone) : null,
    startsAt: v.startsAt ? new Date(v.startsAt) : null,
    expiresAt: v.expiresAt ? new Date(`${v.expiresAt}T23:59:59`) : null,
    isActive: v.isActive === "on",
    excludeSaleItems: v.excludeSaleItems === "on",
  };
  const clash = await db.query.coupons.findFirst({ where: eq(schema.coupons.code, values.code) });
  if (clash && String(clash.id) !== v.id) redirect(`/${locale}/admin/coupons?error=exists`);
  if (v.id) await db.update(schema.coupons).set(values).where(eq(schema.coupons.id, Number(v.id)));
  else await db.insert(schema.coupons).values(values);
  audit(v.id ? "admin.coupon.updated" : "admin.coupon.created", { by: me.email, code: values.code, type: values.type, value: values.value, maxUses: values.maxUses, maxUsesPerPhone: values.maxUsesPerPhone, active: values.isActive });
  revalidatePath("/[locale]/admin/(panel)/coupons", "page");
  redirect(`/${locale}/admin/coupons`);
}

export default async function CouponsPage({ params, searchParams }: PageProps<"/[locale]/admin/coupons">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  await requirePageUser(locale, "admin");
  const t = tr(locale);
  const coupons = await db.select().from(schema.coupons).orderBy(desc(schema.coupons.createdAt));
  const editing = coupons.find((c) => c.id === Number(sp.edit));
  const d = (x: Date | null) => (x ? new Date(x).toISOString().slice(0, 10) : "");

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={t("الكوبونات", "Coupons")} />
      {sp.error && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {sp.error === "exists" ? t("الكود مستخدم", "Code already exists") : t("بيانات غير صحيحة", "Invalid data")}
        </p>
      )}
      <Card title={editing ? t("تعديل كوبون", "Edit coupon") : t("كوبون جديد", "New coupon")}>
        <ActionForm action={saveCoupon} key={editing?.id ?? "new"} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <input type="hidden" name="locale" value={locale} />
          <label className="space-y-1 text-sm">
            <span>{t("الكود", "Code")}</span>
            <input name="code" defaultValue={editing?.code} dir="ltr" required className="input uppercase" />
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("النوع", "Type")}</span>
            <select name="type" defaultValue={editing?.type ?? "percent"} className="input">
              <option value="percent">{t("نسبة %", "Percent %")}</option>
              <option value="fixed">{t("مبلغ ثابت", "Fixed amount")}</option>
              <option value="free_shipping">{t("توصيل مجاني", "Free shipping")}</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("القيمة", "Value")}</span>
            <input name="value" defaultValue={editing?.value ?? "10"} inputMode="decimal" className="input" />
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("حد أدنى للطلب", "Min. order")}</span>
            <input name="minOrderTotal" defaultValue={editing?.minOrderTotal ?? ""} inputMode="decimal" className="input" />
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("أقصى عدد استخدام", "Max uses")}</span>
            <input name="maxUses" defaultValue={editing?.maxUses ?? ""} inputMode="numeric" className="input" />
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("أقصى استخدام لكل رقم هاتف", "Max uses per phone")}</span>
            <input name="maxUsesPerPhone" defaultValue={editing?.maxUsesPerPhone ?? ""} inputMode="numeric" placeholder={t("بلا حد", "Unlimited")} className="input" />
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("يبدأ", "Starts")}</span>
            <input type="date" name="startsAt" defaultValue={d(editing?.startsAt ?? null)} className="input" />
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("ينتهي", "Expires")}</span>
            <input type="date" name="expiresAt" defaultValue={d(editing?.expiresAt ?? null)} className="input" />
          </label>
          <label className="flex items-center gap-1 self-end pb-2 text-sm sm:col-span-2">
            <input type="checkbox" name="excludeSaleItems" defaultChecked={editing?.excludeSaleItems ?? false} />
            {t("ما بينطبق على المنتجات المخفّضة (التخفيضات التلقائية)", "Does not apply to discounted items (automatic sales)")}
          </label>
          <div className="flex items-end gap-3">
            <label className="flex items-center gap-1 pb-2 text-sm">
              <input type="checkbox" name="isActive" defaultChecked={editing?.isActive ?? true} />
              {t("فعّال", "Active")}
            </label>
            <button className="btn-primary">{t("حفظ", "Save")}</button>
          </div>
        </ActionForm>
      </Card>
      {coupons.length > 0 && (
        <Table head={[t("الكود", "Code"), t("الخصم", "Discount"), t("الاستخدام", "Used"), t("ينتهي", "Expires"), t("الحالة", "Status"), ""]}>
          {coupons.map((c) => (
            <tr key={c.id}>
              <Td className="font-mono font-semibold">{c.code}</Td>
              <Td>
                {c.type === "percent" ? `${Number(c.value)}%` : c.type === "fixed" ? c.value : t("توصيل مجاني", "Free shipping")}
                {c.excludeSaleItems && <span className="block text-xs text-neutral-500">{t("بدون المخفّض", "Excl. sale items")}</span>}
              </Td>
              <Td>
                {c.usedCount}
                {c.maxUses ? ` / ${c.maxUses}` : ""}
              </Td>
              <Td className="text-xs">{c.expiresAt ? formatDate(c.expiresAt, locale, false) : "—"}</Td>
              <Td>{c.isActive ? <Badge color="green">{t("فعّال", "Active")}</Badge> : <Badge>{t("متوقف", "Off")}</Badge>}</Td>
              <Td>
                <a href={`?edit=${c.id}`} className="link text-sm">
                  {t("تعديل", "Edit")}
                </a>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
