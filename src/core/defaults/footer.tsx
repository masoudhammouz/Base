import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import type { FooterProps } from "@/core/custom-types";
import { pick } from "@/lib/localized";
import { tr } from "@/lib/t";
import { waLink } from "@/lib/utils";
import { FooterLanguages } from "@/components/store/language-menu";

/** Base footer (default of src/custom/Footer.tsx). */
export function DefaultFooter({ locale, storeName: name, tagline, categories: tree, pages, settings: s }: FooterProps) {
  const t = tr(locale);
  return (
    <footer className="mt-16 border-t bg-neutral-50">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div className="space-y-2">
          <p className="text-lg font-bold text-primary">{name}</p>
          {tagline && <p className="text-sm text-neutral-600">{tagline}</p>}
          <p className="text-sm text-neutral-600">💵 {t("الدفع عند الاستلام", "Cash on delivery")}</p>
        </div>
        <div>
          <p className="mb-3 font-semibold">{t("تسوّق", "Shop")}</p>
          <ul className="space-y-2 text-sm text-neutral-600">
            {tree.slice(0, 6).map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.slug}`} className="hover:text-primary">
                  {pick(c, "name", locale)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-3 font-semibold">{t("معلومات", "Info")}</p>
          <ul className="space-y-2 text-sm text-neutral-600">
            {pages.map((p) => (
              <li key={p.slug}>
                <Link href={`/p/${p.slug}`} className="hover:text-primary">
                  {p.title}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/track" className="hover:text-primary">
                {t("تتبع طلبك", "Track your order")}
              </Link>
            </li>
            <li>
              <Link href="/account" className="hover:text-primary">
                {t("حسابي", "My account")}
              </Link>
            </li>
          </ul>
        </div>
        <div className="space-y-2 text-sm text-neutral-600">
          <p className="mb-3 font-semibold text-neutral-900">{t("تواصل معنا", "Contact us")}</p>
          {s.phone && (
            <p>
              <a href={`tel:${s.phone}`} dir="ltr">
                {s.phone}
              </a>
            </p>
          )}
          {s.whatsapp && (
            <p>
              <a href={waLink(s.whatsapp)} target="_blank" rel="noopener">
                WhatsApp
              </a>
            </p>
          )}
          {s.email && <p>{s.email}</p>}
          <div className="flex gap-3 pt-1">
            {s.instagramUrl && (
              <a href={s.instagramUrl} target="_blank" rel="noopener">
                Instagram
              </a>
            )}
            {s.facebookUrl && (
              <a href={s.facebookUrl} target="_blank" rel="noopener">
                Facebook
              </a>
            )}
            {s.tiktokUrl && (
              <a href={s.tiktokUrl} target="_blank" rel="noopener">
                TikTok
              </a>
            )}
          </div>
          <Suspense>
            <FooterLanguages className="mt-2" />
          </Suspense>
        </div>
      </div>
      <p className="border-t py-4 text-center text-xs text-neutral-500">
        © {new Date().getFullYear()} {name}
      </p>
    </footer>
  );
}
