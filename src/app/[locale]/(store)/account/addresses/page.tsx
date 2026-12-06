import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { getShippingZones } from "@/lib/catalog";
import { tr } from "@/lib/t";
import { ADDRESS_MIN, addressError, addressLabels, cityArea, type AddressField } from "@/lib/address";
import { AccountShell, requireCustomerPage } from "@/components/store/account-shell";
import { deleteAddress, saveAddress } from "../../actions";
import { byLocale } from "@/lib/localized";

/** <title> (same words as the page / account menu); account pages aren't indexed. */
export async function generateMetadata({ params }: PageProps<"/[locale]/account/addresses">): Promise<Metadata> {
  const { locale } = await params;
  return { title: tr(locale)("عناويني", "My addresses"), robots: { index: false } };
}

export default async function AddressesPage({ params, searchParams }: PageProps<"/[locale]/account/addresses">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = tr(locale);
  const customer = await requireCustomerPage(locale, "/account/addresses");
  const [addresses, zones] = await Promise.all([
    db.query.customerAddresses.findMany({ where: eq(schema.customerAddresses.customerId, customer.id), with: { zone: true }, orderBy: [desc(schema.customerAddresses.createdAt)] }),
    getShippingZones(),
  ]);

  const L = addressLabels(t);
  const bad = new Set(String(sp.error ?? "").split(",").filter(Boolean));
  const note = (k: AddressField | "zoneId") =>
    bad.has(k) ? <span className="block text-xs font-medium text-red-600">{k === "zoneId" ? t("اختار منطقة التوصيل", "Select your delivery zone") : addressError(k, t)}</span> : null;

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
                  {[a.zone ? byLocale(locale, a.zone.nameAr, a.zone.nameEn) : "", cityArea(a)].filter(Boolean).join(" — ")}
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
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{L.zone} *</span>
            <select name="zoneId" className="input" required>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {byLocale(locale, z.nameAr, z.nameEn)}
                </option>
              ))}
            </select>
            {note("zoneId")}
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{L.city} *</span>
            <input name="city" required minLength={ADDRESS_MIN.city} autoComplete="address-level2" className="input" aria-invalid={bad.has("city") || undefined} />
            {note("city")}
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{L.area} *</span>
            <input name="area" required minLength={ADDRESS_MIN.area} autoComplete="address-level3" className="input" aria-invalid={bad.has("area") || undefined} />
            {note("area")}
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{L.address} *</span>
            <input name="address" required minLength={ADDRESS_MIN.address} autoComplete="street-address" placeholder={L.addressHint} className="input" aria-invalid={bad.has("address") || undefined} />
            {note("address")}
          </label>
          <button className="btn-primary">{t("حفظ", "Save")}</button>
        </form>
      </div>
    </AccountShell>
  );
}
