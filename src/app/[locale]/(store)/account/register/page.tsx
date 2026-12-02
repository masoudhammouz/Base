import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { RegisterForm } from "../auth-forms";

/** <title> (same words as the page / account menu); account pages aren't indexed. */
export async function generateMetadata({ params }: PageProps<"/[locale]/account/register">): Promise<Metadata> {
  const { locale } = await params;
  return { title: tr(locale)("حساب جديد", "Create account"), robots: { index: false } };
}

export default async function RegisterPage({ params, searchParams }: PageProps<"/[locale]/account/register">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  if (await getCurrentCustomer()) redirect(`/${locale}/account`);
  const t = tr(locale);
  const next = sp.next ? `?next=${encodeURIComponent(String(sp.next))}` : "";
  return (
    <div className="mx-auto max-w-sm px-4 py-12">
      <h1 className="mb-2 text-2xl font-bold">{t("حساب جديد", "Create account")}</h1>
      <p className="mb-6 text-sm text-neutral-600">{t("تابع طلباتك، احفظ عناوينك ووصلك إشعار بكل تحديث.", "Track orders, save addresses and get notified on every update.")}</p>
      <Suspense>
        <RegisterForm />
      </Suspense>
      <p className="mt-6 text-center text-sm text-neutral-600">
        {t("عندك حساب؟", "Have an account?")}{" "}
        <Link href={`/account/login${next}`} className="link font-medium">
          {t("سجّل دخول", "Log in")}
        </Link>
      </p>
    </div>
  );
}
