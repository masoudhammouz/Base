import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { getShippingZones } from "@/lib/catalog";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getCitySuggestions } from "@/lib/address-suggestions";
import { getBostaCheckoutLocations } from "@/lib/bosta/checkout";
import { BOSTA_AREA_EN, BOSTA_SUB_AREA_EN } from "@/lib/bosta/names-en";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { CheckoutForm } from "./checkout-form";

export async function generateMetadata({ params }: PageProps<"/[locale]/checkout">): Promise<Metadata> {
  const { locale } = await params;
  return { title: tr(locale)("إتمام الطلب", "Checkout"), robots: { index: false } };
}

export default async function CheckoutPage({ params, searchParams }: PageProps<"/[locale]/checkout">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const [s, zones, customer, cities, bostaLocations] = await Promise.all([getSettings(), getShippingZones(), getCurrentCustomer(), getCitySuggestions(), getBostaCheckoutLocations()]);
  // English area names on /en and /he (display only; Arabic for ids not in the list). Sorted like the Arabic list.
  const locations =
    bostaLocations && locale !== "ar"
      ? bostaLocations
          .map((l) => ({ ...l, nameEn: BOSTA_SUB_AREA_EN[l.id] ?? null, areaNameEn: BOSTA_AREA_EN[l.areaId] ?? null }))
          .sort((a, b) => (a.areaNameEn || a.areaName).localeCompare(b.areaNameEn || b.areaName) || (a.nameEn || a.name).localeCompare(b.nameEn || b.name))
      : bostaLocations;
  const addresses = customer
    ? await db
        .select({ id: schema.customerAddresses.id, label: schema.customerAddresses.label, zoneId: schema.customerAddresses.shippingZoneId, city: schema.customerAddresses.city, area: schema.customerAddresses.area, address: schema.customerAddresses.address })
        .from(schema.customerAddresses)
        .where(eq(schema.customerAddresses.customerId, customer.id))
        .orderBy(desc(schema.customerAddresses.isDefault), desc(schema.customerAddresses.createdAt))
    : [];

  return (
    <div className="mx-auto max-w-5xl px-3 py-6 sm:px-6">
      <h1 className="mb-6 text-2xl font-bold">{tr(locale)("إتمام الطلب", "Checkout")}</h1>
      <CheckoutForm
        zones={zones}
        currency={s.currencyCode}
        customer={customer ? { name: customer.name, phone: customer.phone, email: customer.email } : null}
        addresses={addresses}
        initialZone={Number(sp.zone) || null}
        citySuggestions={cities}
        bostaLocations={locations}
      />
    </div>
  );
}
