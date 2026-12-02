import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { LoginForm } from "../auth-forms";

/** <title> (same words as the page / account menu); account pages aren't indexed. */
export async function generateMetadata({ params }: PageProps<"/[locale]/account/login">): Promise<Metadata> {
  const { locale } = await params;
  return { title: tr(locale)("تسجيل الدخول", "Log in"), robots: { index: false } };
}

export default async function CustomerLoginPage({ params, searchParams }: PageProps<"/[locale]/account/login">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  if (await getCurrentCustomer()) redirect(`/${locale}/account`);
  const t = tr(locale);
  const next = sp.next ? `?next=${encodeURIComponent(String(sp.next))}` : "";
  return (
    <div className="mx-auto max-w-sm px-4 py-12">
      <h1 className="mb-6 text-2xl font-bold">{t("تسجيل الدخول", "Log in")}</h1>
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="mt-6 text-center text-sm text-neutral-600">
        {t("ما عندك حساب؟", "No account?")}{" "}
        <Link href={`/account/register${next}`} className="link font-medium">
          {t("أنشئ حساب", "Create one")}
        </Link>
      </p>
      <p className="mt-2 text-center text-xs text-neutral-500">{t("نسيت كلمة المرور؟ تواصل معنا على واتساب.", "Forgot your password? Contact us on WhatsApp.")}</p>
    </div>
  );
}
