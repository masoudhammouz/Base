import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getSettings, getShareSettings, toPublicSettings } from "@/lib/settings";
import { cloudinaryConfigured } from "@/lib/cloudinary";
import { SettingsForm } from "./settings-form";

export async function generateMetadata() {
  const t = await getTranslations("admin.settings");
  return { title: t("title") };
}

export default async function SettingsPage({ params }: PageProps<"/[locale]/admin/settings">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await getCurrentUser();
  if (!user || user.role === "staff") redirect(`/${locale}/admin`);

  const t = await getTranslations("admin.settings");
  const [s, share] = await Promise.all([getSettings(), getShareSettings()]);
  const settings = toPublicSettings(s);

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <SettingsForm settings={settings} share={share} canUpload={cloudinaryConfigured()} />
    </div>
  );
}
