import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { getShippingZones } from "@/lib/catalog";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getCitySuggestions } from "@/lib/address-suggestions";
import { getBostaCheckoutLocations } from "@/lib/bosta/checkout";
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
        bostaLocations={bostaLocations}
      />
    </div>
  );
}
