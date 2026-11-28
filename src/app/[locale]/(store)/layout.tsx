import { Suspense } from "react";
import Script from "next/script";
import { setRequestLocale } from "next-intl/server";
import { getSettings } from "@/lib/settings";
import { getCategoryTree, getFooterPages } from "@/lib/catalog";
import { getRunningSales } from "@/lib/sales";
import { pick } from "@/lib/localized";
import { img } from "@/lib/images";
import { tr } from "@/lib/t";
import { waLink } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { CartProvider } from "@/components/store/cart";
import { CartToast, HeaderActions, MobileMenu } from "@/components/store/header-client";

export default async function StoreLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = tr(locale);
  const [s, tree, pages, running] = await Promise.all([getSettings(), getCategoryTree(), getFooterPages(), getRunningSales()]);
  // The "Sale" link shows only while at least one sale is running.
  const showSale = running.length > 0;
  const name = pick(s, "storeName", locale);
  const announcement = pick(s, "announcement", locale);

  return (
    <CartProvider>
      {announcement && <div className="bg-primary px-4 py-2 text-center text-xs font-medium text-white sm:text-sm">{announcement}</div>}

      <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-3 sm:px-6">
          <div className="flex items-center gap-1">
            <MobileMenu tree={tree} storeName={name} showSale={showSale} />
            <Link href="/" className="flex items-center" aria-label={name}>
              {s.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img(s.logoUrl, 240)} alt={name} className="h-9 w-auto sm:h-10" />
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

          <HeaderActions />
        </div>
      </header>

      <main className="min-h-[60vh]">{children}</main>

      <footer className="mt-16 border-t bg-neutral-50">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div className="space-y-2">
            <p className="text-lg font-bold text-primary">{name}</p>
            {pick(s, "tagline", locale) && <p className="text-sm text-neutral-600">{pick(s, "tagline", locale)}</p>}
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
                    {pick(p, "title", locale)}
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
              <LanguageSwitcher className="mt-2" />
            </Suspense>
          </div>
        </div>
        <p className="border-t py-4 text-center text-xs text-neutral-500">
          © {new Date().getFullYear()} {name}
        </p>
      </footer>

      {s.whatsapp && (
        <a
          href={waLink(s.whatsapp, t("مرحبا، عندي سؤال", "Hi, I have a question"))}
          target="_blank"
          rel="noopener"
          aria-label="WhatsApp"
          className="fixed bottom-4 end-4 z-40 flex size-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition hover:scale-105"
        >
          <svg viewBox="0 0 24 24" className="size-7" fill="currentColor" aria-hidden>
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1.1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.4-.2Z" />
          </svg>
        </a>
      )}
      <CartToast />

      {s.metaPixelId && /^\d+$/.test(s.metaPixelId) && (
        <Script id="meta-pixel" strategy="lazyOnload">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${s.metaPixelId}');fbq('track','PageView');`}
        </Script>
      )}
      {s.gaMeasurementId && /^G-[A-Z0-9]+$/.test(s.gaMeasurementId) && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${s.gaMeasurementId}`} strategy="lazyOnload" />
          <Script id="ga" strategy="lazyOnload">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${s.gaMeasurementId}');`}
          </Script>
        </>
      )}
    </CartProvider>
  );
}
