import { Link } from "@/i18n/navigation";
import type { ProductCardProps } from "@/core/custom-types";
import { productImg, productSrcSet } from "@/lib/images";
import { formatPrice } from "@/lib/utils";
import { tr } from "@/lib/t";

/** Base product card (default of src/custom/ProductCard.tsx). */
export function DefaultProductCard({ product: p, locale, priority = false }: ProductCardProps) {
  const t = tr(locale);
  const { price, was, onSale, badge } = p.pricing;
  const soldOut = !p.inStock;

  return (
    <Link href={p.href} className="group block">
      <div className="relative aspect-[3/4] overflow-hidden rounded-card bg-neutral-100">
        {p.image1 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={productImg(p.image1, 600)}
            srcSet={productSrcSet(p.image1, [300, 400, 500, 600])}
            sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
            alt={p.name}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            className={`h-full w-full object-cover transition duration-500 ${p.image2 ? "group-hover:opacity-0" : "group-hover:scale-105"} ${soldOut ? "opacity-60" : ""}`}
          />
        )}
        {p.image2 && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={productImg(p.image2, 600)}
            srcSet={productSrcSet(p.image2, [300, 400, 500, 600])}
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
              {onSale && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white">{badge}</span>}
              {p.isNew && <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-900 shadow-sm">{t("جديد", "New")}</span>}
              {p.lowStock && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-medium text-white">{t("آخر القطع", "Last pieces")}</span>}
            </>
          )}
        </div>
      </div>
      <div className="mt-2 space-y-1">
        {/* Not a heading: cards sit under h1 (category) or h2 (home sections); an h3 broke the heading order. */}
        <p className="line-clamp-1 text-sm text-neutral-800">{p.name}</p>
        <p className="flex items-baseline gap-2 text-sm">
          <span className={`font-bold ${onSale ? "text-accent" : ""}`}>{formatPrice(price, p.currency, locale)}</span>
          {was && <span className="text-xs text-neutral-400 line-through">{formatPrice(was, p.currency, locale)}</span>}
        </p>
        {p.colors.length > 1 && (
          <div className="flex gap-1">
            {p.colors.slice(0, 6).map((c) => (
              <span key={c.hex + c.name} title={c.name} className="size-3 rounded-full border border-neutral-300" style={{ background: c.hex }} />
            ))}
          </div>
        )}
        {p.longSleeve && <p data-long-sleeve="" className="text-xs text-neutral-600">{t("كم طويل متوفر", "Long sleeve available")}</p>}
      </div>
    </Link>
  );
}
