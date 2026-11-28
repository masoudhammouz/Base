import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { logout } from "../login/actions";
import { AdminNav } from "./admin-nav";

export const metadata = { robots: { index: false } };

export default async function AdminLayout({ children, params }: LayoutProps<"/[locale]/admin">) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Real check against the DB (proxy.ts only does a quick cookie check).
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/admin/login`);

  const t = await getTranslations("common");
  const ta = await getTranslations("admin");
  const s = await getSettings();

  return (
    <div className="flex min-h-screen bg-neutral-50">
      <aside className="hidden w-60 shrink-0 flex-col border-e bg-white md:flex">
        <div className="border-b px-5 py-4">
          <p className="font-bold text-primary">{pick(s, "storeName", locale)}</p>
          <p className="text-xs text-neutral-500">{ta("panel")}</p>
        </div>
        <AdminNav />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b bg-white px-6 py-3">
          <span className="text-sm text-neutral-600">{user.name}</span>
          <div className="flex items-center gap-4">
            <Link href="/" className="text-sm hover:underline" target="_blank">
              {t("viewStore")}
            </Link>
            <Suspense>
              <LanguageSwitcher />
            </Suspense>
            <form action={logout}>
              <input type="hidden" name="locale" value={locale} />
              <button type="submit" className="text-sm text-red-600 hover:underline">
                {t("logout")}
              </button>
            </form>
          </div>
        </header>
        <div className="md:hidden border-b bg-white">
          <AdminNav horizontal />
        </div>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
