import { Link } from "@/i18n/navigation";
import type { ProductCard as Card } from "@/lib/catalog";
import { img, srcSet } from "@/lib/images";
import { formatPrice } from "@/lib/utils";
import { saleBadge } from "@/lib/sale-badge";
import { tr } from "@/lib/t";

export function ProductCard({
  p,
  locale,
  currency,
  lowStock,
  priority = false,
}: {
  p: Card;
  locale: string;
  currency: string;
  lowStock: number;
  priority?: boolean;
}) {
  const t = tr(locale);
  const name = locale === "ar" ? p.nameAr : p.nameEn;
  // A real sale wins; otherwise the manual "was" price (display only) as before.
  const manual = !p.sale && !!p.compareAtPrice && Number(p.compareAtPrice) > Number(p.price);
  const sale = !!p.sale || manual;
  const now = p.sale && p.salePrice ? p.salePrice : p.price;
  const was = p.sale ? p.price : manual ? p.compareAtPrice! : null;
  const badge = p.sale ? saleBadge(p.sale, locale, currency) : manual ? `-${Math.round((1 - Number(p.price) / Number(p.compareAtPrice)) * 100)}%` : "";
  const soldOut = p.stock === 0;

  return (
    <Link href={`/products/${p.slug}`} className="group block">
      <div className="relative aspect-[3/4] overflow-hidden rounded-card bg-neutral-100">
        {p.image1 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img(p.image1, 600)}
            srcSet={srcSet(p.image1, [240, 360, 480, 600, 800])}
            sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
            alt={name}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            className={`h-full w-full object-cover transition duration-500 ${p.image2 ? "group-hover:opacity-0" : "group-hover:scale-105"} ${soldOut ? "opacity-60" : ""}`}
          />
        )}
        {p.image2 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img(p.image2, 600)}
            srcSet={srcSet(p.image2, [240, 360, 480, 600, 800])}
            sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover opacity-0 transition duration-500 group-hover:opacity-100"
          />
        )}
        <div className="absolute start-2 top-2 flex flex-col items-start gap-1">
          {soldOut ? (
            <span className="rounded-full bg-neutral-900 px-2 py-0.5 text-[11px] font-medium text-white">{t("نفدت الكمية", "Sold out")}</span>
          ) : (
            <>
              {sale && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white">{badge}</span>}
              {p.isNew && <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-900 shadow-sm">{t("جديد", "New")}</span>}
              {p.stock <= lowStock && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-medium text-white">{t("آخر القطع", "Last pieces")}</span>}
            </>
          )}
        </div>
      </div>
      <div className="mt-2 space-y-1">
        <h3 className="line-clamp-1 text-sm text-neutral-800">{name}</h3>
        <p className="flex items-baseline gap-2 text-sm">
          <span className={`font-bold ${sale ? "text-accent" : ""}`}>{formatPrice(now, currency, locale)}</span>
          {was && <span className="text-xs text-neutral-400 line-through">{formatPrice(was, currency, locale)}</span>}
        </p>
        {p.colors.length > 1 && (
          <div className="flex gap-1">
            {p.colors.slice(0, 6).map((c) => (
              <span key={c.hex + c.nameEn} title={locale === "ar" ? c.nameAr : c.nameEn} className="size-3 rounded-full border border-neutral-300" style={{ background: c.hex }} />
            ))}
          </div>
        )}
      </div>
    </Link>
  );
}

export function ProductGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-5">{children}</div>;
}
