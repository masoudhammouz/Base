import { notFound, redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { productImg } from "@/lib/images";
import { filtersQuery, getOpenSession, nextUnchecked, parseFilters, productForCount } from "@/lib/stocktake";
import { Link } from "@/i18n/navigation";
import { Badge, EmptyState } from "@/components/ui";
import { Counter } from "./counter";

export default async function StocktakeProductPage({ params, searchParams }: PageProps<"/[locale]/admin/stocktake/[productId]">) {
  const { locale, productId } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "staff");
  const t = tr(locale);
  const f = parseFilters(await searchParams);

  const session = await getOpenSession();
  if (!session) redirect(`/${locale}/admin/stocktake`);
  const id = Number(productId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const [data, next] = await Promise.all([productForCount(session.id, id, locale), nextUnchecked(session.id, f, locale, id)]);
  if (!data) notFound();

  const backHref = `/admin/stocktake${filtersQuery(f)}`;
  const nextHref = next ? `/admin/stocktake/${next}${filtersQuery(f)}` : null;

  const header = (
    <div className="flex items-center gap-3">
      <Link href={backHref} aria-label={t("رجوع", "Back")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border text-xl">
        <span className="rtl:rotate-180">←</span>
      </Link>
      {data.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={productImg(data.image, 96)} alt="" className="h-12 w-9 shrink-0 rounded-lg bg-neutral-100 object-cover" />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{pick(data.product, "name", locale)}</p>
        <p className="flex items-center gap-1.5 text-xs text-neutral-500">
          <span className="truncate">{session.name}</span>
          {data.product.status === "draft" && <Badge>{t("مسودة", "Draft")}</Badge>}
          {data.checked && <Badge color="green">✓ {t("انعدّ", "Counted")}</Badge>}
        </p>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl">
      {data.groups.length === 0 ? (
        <>
          <div className="mb-4">{header}</div>
          <EmptyState>{t("هالمنتج ما إله متغيرات", "This product has no variants")}</EmptyState>
        </>
      ) : (
        <Counter
          key={`${session.id}-${id}`}
          sessionId={session.id}
          productId={id}
          groups={data.groups}
          initiallyChecked={data.checked}
          nextHref={nextHref}
          backHref={backHref}
          header={header}
        />
      )}
    </div>
  );
}
