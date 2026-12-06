import { Link } from "@/i18n/navigation";
import type { HeaderProps } from "@/core/custom-types";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { tr } from "@/lib/t";
import { HeaderActions, MobileMenu } from "@/components/store/header-client";
import { LanguageMenu } from "@/components/store/language-menu";

/**
 * Base header (default of src/custom/Header.tsx).
 * Reusable client pieces: HeaderActions (search, account, cart with count —
 * its cart link carries `data-cart-icon` for AddToCartFeedback) and MobileMenu.
 */
export function DefaultHeader({ locale, storeName: name, logoUrl, categories: tree, showSale, themeToggle }: HeaderProps) {
  const t = tr(locale);
  return (
    <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-3 sm:px-6">
        <div className="flex items-center gap-1">
          <MobileMenu tree={tree} storeName={name} showSale={showSale} />
          <Link href="/" className="flex items-center" aria-label={name}>
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img(logoUrl, 240)} alt={name} className="h-9 w-auto sm:h-10" />
            ) : (
              <span className="text-xl font-bold tracking-tight text-primary">{name}</span>
            )}
          </Link>
        </div>

        <nav className="hidden flex-1 items-center justify-center gap-1 lg:flex">
          {tree.slice(0, 7).map((c) => (
            <div key={c.id} className="group relative">
              <Link href={`/c/${c.slug}`} className="block rounded-lg px-3 py-2 text-sm font-medium hover:bg-neutral-100">
                {pick(c, "name", locale)}
              </Link>
              {c.children.length > 0 && (
                <div className="invisible absolute start-0 top-full min-w-48 rounded-xl border bg-white p-2 opacity-0 shadow-lg transition group-hover:visible group-hover:opacity-100">
                  {c.children.map((ch) => (
                    <Link key={ch.id} href={`/c/${ch.slug}`} className="block rounded-lg px-3 py-2 text-sm hover:bg-neutral-50">
                      {pick(ch, "name", locale)}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
          {showSale && (
            <Link href="/sale" className="rounded-lg px-3 py-2 text-sm font-medium text-accent hover:bg-neutral-100">
              {t("العروض", "Sale")}
            </Link>
          )}
        </nav>

        <div className="flex items-center">
          <LanguageMenu />
          {themeToggle}
          <HeaderActions />
        </div>
      </div>
    </header>
  );
}
