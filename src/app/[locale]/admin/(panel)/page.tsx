import { getTranslations, setRequestLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { Link } from "@/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("admin.dashboard");
  return { title: t("title") };
}

export default async function DashboardPage({ params }: PageProps<"/[locale]/admin">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin.dashboard");
  const user = await getCurrentUser();

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">{t("hello", { name: user?.name ?? "" })}</h1>
      <p className="text-neutral-600">{t("intro")}</p>
      <Link href="/admin/settings" className="btn-primary">
        {t("goSettings")}
      </Link>
    </div>
  );
}
