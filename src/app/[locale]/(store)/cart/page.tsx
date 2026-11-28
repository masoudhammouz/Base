import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { getShippingZones } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { tr } from "@/lib/t";
import { CartView } from "./cart-view";

export async function generateMetadata({ params }: PageProps<"/[locale]/cart">): Promise<Metadata> {
  const { locale } = await params;
  return { title: tr(locale)("السلة", "Cart"), robots: { index: false } };
}

export default async function CartPage({ params }: PageProps<"/[locale]/cart">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [s, zones] = await Promise.all([getSettings(), getShippingZones()]);
  return (
    <div className="mx-auto max-w-5xl px-3 py-6 sm:px-6">
      <h1 className="mb-6 text-2xl font-bold">{tr(locale)("سلة التسوق", "Shopping cart")}</h1>
      <CartView zones={zones} currency={s.currencyCode} />
    </div>
  );
}
