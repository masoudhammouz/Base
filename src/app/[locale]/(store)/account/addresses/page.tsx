import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { getShippingZones } from "@/lib/catalog";
import { tr } from "@/lib/t";
import { AccountShell, requireCustomerPage } from "@/components/store/account-shell";
import { deleteAddress, saveAddress } from "../../actions";

export default async function AddressesPage({ params }: PageProps<"/[locale]/account/addresses">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = tr(locale);
  const customer = await requireCustomerPage(locale, "/account/addresses");
  const [addresses, zones] = await Promise.all([
    db.query.customerAddresses.findMany({ where: eq(schema.customerAddresses.customerId, customer.id), with: { zone: true }, orderBy: [desc(schema.customerAddresses.createdAt)] }),
    getShippingZones(),
  ]);

  return (
    <AccountShell locale={locale} active="addresses" customer={customer}>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          {addresses.length === 0 && <p className="text-sm text-neutral-500">{t("ما في عناوين محفوظة", "No saved addresses")}</p>}
          {addresses.map((a) => (
            <div key={a.id} className="flex justify-between gap-3 rounded-2xl border p-4 text-sm">
              <div>
                {a.label && <p className="font-semibold">{a.label}</p>}
                <p>
                  {a.zone ? (locale === "ar" ? a.zone.nameAr : a.zone.nameEn) : ""} {a.city ? `— ${a.city}` : ""}
                </p>
                <p className="text-neutral-600">{a.address}</p>
              </div>
              <form action={deleteAddress}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="locale" value={locale} />
                <button className="text-xs text-red-600">{t("حذف", "Delete")}</button>
              </form>
            </div>
          ))}
        </div>
        <form action={saveAddress} className="space-y-3 rounded-2xl border p-5">
          <input type="hidden" name="locale" value={locale} />
          <p className="font-semibold">{t("عنوان جديد", "New address")}</p>
          <input name="label" placeholder={t("اسم العنوان (البيت، الشغل…)", "Label (Home, Work…)")} className="input" />
          <select name="zoneId" className="input" required>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {locale === "ar" ? z.nameAr : z.nameEn}
              </option>
            ))}
          </select>
          <input name="city" placeholder={t("المدينة", "City")} className="input" />
          <input name="address" required minLength={3} placeholder={t("العنوان بالتفصيل", "Full address")} className="input" />
          <button className="btn-primary">{t("حفظ", "Save")}</button>
        </form>
      </div>
    </AccountShell>
  );
}
