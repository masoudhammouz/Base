import { getLocale } from "next-intl/server";
import { tr } from "@/lib/t";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = tr(await getLocale());
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-6xl font-bold text-primary">404</p>
      <p className="text-neutral-600">{t("الصفحة مش موجودة", "Page not found")}</p>
      <Link href="/" className="btn-primary">
        {t("الرئيسية", "Home")}
      </Link>
    </div>
  );
}
