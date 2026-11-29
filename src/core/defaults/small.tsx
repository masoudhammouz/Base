import { Link } from "@/i18n/navigation";
import type { CategoryHeaderProps, NotFoundProps } from "@/core/custom-types";
import { tr } from "@/lib/t";

/** Base category title (default of src/custom/CategoryHeader.tsx). An accent color, if set, shows as a small bar. */
export function DefaultCategoryHeader({ category: c }: CategoryHeaderProps) {
  return (
    <div className="mb-5">
      {c.accentColor && <span aria-hidden className="mb-2 block h-1 w-10 rounded-full" style={{ background: c.accentColor }} />}
      <h1 className="text-2xl font-bold sm:text-3xl">{c.name}</h1>
      {c.description && <p className="mt-1 text-sm text-neutral-600">{c.description}</p>}
    </div>
  );
}

/** Base 404 (default of src/custom/NotFound.tsx). */
export function DefaultNotFound({ locale }: NotFoundProps) {
  const t = tr(locale);
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-6xl font-bold text-primary">404</h1>
      <p className="text-neutral-600">{t("الصفحة مش موجودة", "Page not found")}</p>
      <Link href="/" className="btn-primary">
        {t("الرئيسية", "Home")}
      </Link>
    </div>
  );
}
