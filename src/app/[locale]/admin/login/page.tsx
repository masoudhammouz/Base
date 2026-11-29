import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { LanguageSwitcher } from "@/components/language-switcher";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.login");
  return { title: t("title"), robots: { index: false } };
}

export default async function LoginPage({ params }: PageProps<"/[locale]/admin/login">) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await getCurrentUser()) redirect(`/${locale}/admin`);

  const t = await getTranslations("admin.login");
  const s = await getSettings();

  return (
    <main data-admin className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border bg-white p-8 shadow-sm">
        <div className="space-y-1 text-center">
          <p className="text-lg font-bold text-primary">{pick(s, "storeName", locale)}</p>
          <h1 className="text-sm text-neutral-500">{t("title")}</h1>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
        <div className="text-center">
          <Suspense>
            <LanguageSwitcher className="text-neutral-500" />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
