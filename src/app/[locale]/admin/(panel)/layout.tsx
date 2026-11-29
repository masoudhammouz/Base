import { Suspense } from "react";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { logout } from "../login/actions";
import { AdminNav } from "./admin-nav";
import { ActionForm } from "@/components/form";
import { MobileAdminMenu } from "./mobile-menu";

export const metadata = { robots: { index: false } };

export default async function AdminLayout({ children, params }: LayoutProps<"/[locale]/admin">) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Real check against the DB (proxy.ts only does a quick cookie check).
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/admin/login`);

  const t = tr(locale);
  const s = await getSettings();
  const name = pick(s, "storeName", locale);

  return (
    <div data-admin className="flex min-h-screen bg-neutral-50">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto border-e bg-white lg:flex print:hidden">
        <div className="border-b px-5 py-4">
          <p className="font-bold text-primary">{name}</p>
          <p className="text-xs text-neutral-500">{t("لوحة التحكم", "Admin panel")}</p>
        </div>
        <AdminNav role={user.role} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b bg-white px-4 py-3 lg:px-6 print:hidden">
          <div className="flex items-center gap-3">
            <MobileAdminMenu role={user.role} storeName={name} />
            <span className="text-sm text-neutral-600">{user.name}</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/" className="hidden text-sm hover:underline sm:inline" target="_blank">
              {t("عرض المتجر", "View store")}
            </Link>
            <Suspense>
              <LanguageSwitcher />
            </Suspense>
            <ActionForm action={logout}>
              <input type="hidden" name="locale" value={locale} />
              <button type="submit" className="text-sm text-red-600 hover:underline">
                {t("خروج", "Log out")}
              </button>
            </ActionForm>
          </div>
        </header>
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
