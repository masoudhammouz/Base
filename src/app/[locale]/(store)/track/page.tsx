import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { orderToken } from "@/lib/orders";
import { normalizePhone, phoneError } from "@/lib/utils";
import { clientIp, hitLimit } from "@/lib/rate-limit";
import { tr } from "@/lib/t";
import { storeLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: PageProps<"/[locale]/track">): Promise<Metadata> {
  const { locale } = await params;
  return { title: tr(locale)("تتبع طلبك", "Track your order") };
}

async function track(fd: FormData) {
  "use server";
  const locale = storeLocale(fd.get("locale"));
  // Guessing order number + phone: 20 tries per 10 minutes per IP (src/lib/rate-limit.ts).
  if (await hitLimit(`track:${await clientIp()}`, 20, 10 * 60_000)) redirect(`/${locale}/track?error=rate`);
  const number = Number(String(fd.get("number") ?? "").replace(/\D/g, ""));
  const phone = normalizePhone(String(fd.get("phone") ?? ""));
  if (!phone) redirect(`/${locale}/track?error=phone`);
  if (!number) redirect(`/${locale}/track?error=1`);
  const order = await db.query.orders.findFirst({ where: and(eq(schema.orders.orderNumber, number), eq(schema.orders.phone, phone)) });
  if (!order) redirect(`/${locale}/track?error=1`);
  redirect(`/${locale}/orders/${order.orderNumber}?t=${orderToken(order.id)}`);
}

export default async function TrackPage({ params, searchParams }: PageProps<"/[locale]/track">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = tr(locale);
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="mb-2 text-2xl font-bold">{t("تتبع طلبك", "Track your order")}</h1>
      <p className="mb-6 text-sm text-neutral-600">{t("دخّل رقم الطلب ورقم الهاتف اللي طلبت فيه.", "Enter your order number and the phone you ordered with.")}</p>
      <form action={track} className="space-y-4">
        <input type="hidden" name="locale" value={locale} />
        <label className="block space-y-1 text-sm">
          <span className="font-medium">{t("رقم الطلب", "Order number")}</span>
          <input name="number" required inputMode="numeric" dir="ltr" placeholder="100001" className="input" />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">{t("رقم الهاتف", "Phone")}</span>
          <input name="phone" required type="tel" dir="ltr" placeholder="059xxxxxxx" className="input" />
        </label>
        {sp.error && <p className="text-sm text-red-600">{sp.error === "phone"
              ? phoneError(t)
              : sp.error === "rate"
                ? t("محاولات كثيرة، جرّب بعد شوي", "Too many attempts, try again shortly")
                : t("ما لقينا طلب بهالمعلومات", "No order found with these details")}</p>}
        <button className="btn-primary w-full">{t("عرض الطلب", "Show order")}</button>
      </form>
    </div>
  );
}
