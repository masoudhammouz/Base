import { notFound } from "next/navigation";
import { addressLine } from "@/lib/address";
import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser, requireUser } from "@/lib/auth";
import { STATUS_COLORS, STATUS_LABELS } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { formatDate, formatPrice, waLink } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { ActionForm } from "@/components/form";
import { Badge, Card, PageHeader, Stat, Table, Td } from "@/components/ui";

async function updateCustomer(fd: FormData) {
  "use server";
  await requireUser("staff");
  const id = Number(fd.get("id"));
  const patch: Partial<typeof schema.customers.$inferInsert> = {};
  if (fd.has("notes")) patch.notes = String(fd.get("notes")).slice(0, 2000) || null;
  if (fd.get("block") === "1") {
    patch.isBlocked = true;
    patch.blockReason = String(fd.get("blockReason") ?? "").slice(0, 300) || null;
  }
  if (fd.get("block") === "0") {
    patch.isBlocked = false;
    patch.blockReason = null;
  }
  await db.update(schema.customers).set(patch).where(eq(schema.customers.id, id));
  revalidatePath("/[locale]/admin/(panel)/customers/[id]", "page");
}

export default async function CustomerPage({ params }: PageProps<"/[locale]/admin/customers/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();
  const customer = await db.query.customers.findFirst({ where: eq(schema.customers.id, Number(id)), with: { addresses: { with: { zone: true } } } });
  if (!customer) notFound();
  const orders = await db.select().from(schema.orders).where(eq(schema.orders.customerId, customer.id)).orderBy(desc(schema.orders.createdAt));
  const valid = orders.filter((o) => o.status !== "cancelled" && o.status !== "returned");
  const spent = valid.reduce((sum, o) => sum + Number(o.total), 0);
  const refused = orders.filter((o) => o.status === "returned").length;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={customer.name}
        subtitle={
          <span dir="ltr">
            {customer.phone} {customer.email && `· ${customer.email}`}
          </span>
        }
        actions={
          <a href={waLink(customer.phone)} target="_blank" rel="noopener" className="btn-secondary">
            💬 WhatsApp
          </a>
        }
      />
      {customer.isBlocked && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          ⚠ {t("محظور", "Blocked")}: {customer.blockReason}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label={t("الطلبات", "Orders")} value={orders.length} />
        <Stat label={t("المشتريات", "Spent")} value={formatPrice(spent, s.currencyCode, locale)} />
        <Stat label={t("رفض استلام", "Refused")} value={<span className={refused ? "text-red-600" : ""}>{refused}</span>} />
        <Stat label={t("حساب", "Account")} value={customer.passwordHash ? "✓" : "—"} hint={customer.lastLoginAt ? formatDate(customer.lastLoginAt, locale) : undefined} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Table head={["#", t("التاريخ", "Date"), t("الإجمالي", "Total"), t("الحالة", "Status")]}>
          {orders.map((o) => (
            <tr key={o.id}>
              <Td>
                <Link href={`/admin/orders/${o.id}`} className="link">
                  #{o.orderNumber}
                </Link>
              </Td>
              <Td className="text-xs">{formatDate(o.createdAt, locale)}</Td>
              <Td>{formatPrice(o.total, s.currencyCode, locale)}</Td>
              <Td>
                <Badge color={STATUS_COLORS[o.status]}>{t(...STATUS_LABELS[o.status])}</Badge>
              </Td>
            </tr>
          ))}
        </Table>
        <div className="space-y-6">
          <Card title={t("ملاحظات", "Notes")}>
            <ActionForm action={updateCustomer} className="space-y-2">
              <input type="hidden" name="id" value={customer.id} />
              <textarea name="notes" defaultValue={customer.notes ?? ""} rows={3} className="input" />
              <button className="btn-secondary w-full">{t("حفظ", "Save")}</button>
            </ActionForm>
          </Card>
          <Card title={t("القائمة السوداء", "Blocklist")}>
            <ActionForm action={updateCustomer} className="space-y-2">
              <input type="hidden" name="id" value={customer.id} />
              {customer.isBlocked ? (
                <>
                  <input type="hidden" name="block" value="0" />
                  <button className="btn-secondary w-full">{t("إزالة الحظر", "Unblock")}</button>
                </>
              ) : (
                <>
                  <input type="hidden" name="block" value="1" />
                  <input name="blockReason" placeholder={t("السبب (مثلاً: رفض الاستلام مرتين)", "Reason (e.g. refused twice)")} className="input" />
                  <button className="btn-danger w-full">{t("حظر الزبون", "Block customer")}</button>
                  <p className="text-xs text-neutral-500">{t("الزبون المحظور بيقدر يطلب، بس الطلب بيطلعلك عليه تحذير.", "Blocked customers can still order, but you'll see a warning.")}</p>
                </>
              )}
            </ActionForm>
          </Card>
          {customer.addresses.length > 0 && (
            <Card title={t("العناوين", "Addresses")}>
              <ul className="space-y-2 text-sm">
                {customer.addresses.map((a) => (
                  <li key={a.id}>
                    {addressLine(a, a.zone ? (locale === "ar" ? a.zone.nameAr : a.zone.nameEn) : null)}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
