import Script from "next/script";
import { setRequestLocale } from "next-intl/server";
import { getSettings, toPublicSettings } from "@/lib/settings";
import { getCategoryTree, getFooterPages, getShippingZones } from "@/lib/catalog";
import { toZoneInfo } from "@/core/slot-data";
import { getRunningSales } from "@/lib/sales";
import { announcementMessages } from "@/lib/home-content";
import { pick } from "@/lib/localized";
import { tr } from "@/lib/t";
import { waLink } from "@/lib/utils";
import { CartProvider } from "@/components/store/cart";
import { AddToCartFeedbackHost } from "@/components/store/add-to-cart-host";
import { AnnouncementBar } from "@/custom/AnnouncementBar";
import { Header } from "@/custom/Header";
import { Footer } from "@/custom/Footer";
import { ThemeToggle } from "@/custom/ThemeToggle";

export default async function StoreLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = tr(locale);
  const [s, tree, pages, running, zones] = await Promise.all([getSettings(), getCategoryTree(), getFooterPages(), getRunningSales(), getShippingZones()]);
  const settings = toPublicSettings(s);
  // The "Sale" link shows only while at least one sale is running.
  const showSale = running.length > 0;
  const name = pick(s, "storeName", locale);
  const messages = announcementMessages(s, locale);

  return (
    <CartProvider>
      {messages.length > 0 && <AnnouncementBar locale={locale} messages={messages} settings={settings} />}

      <Header
        locale={locale}
        storeName={name}
        logoUrl={s.logoUrl}
        categories={tree}
        showSale={showSale}
        settings={settings}
        themeToggle={s.themeToggle ? <ThemeToggle locale={locale} /> : null}
      />

      <main className="min-h-[60vh]">{children}</main>

      <Footer
        locale={locale}
        storeName={name}
        tagline={pick(s, "tagline", locale)}
        categories={tree}
        pages={pages.map((p) => ({ slug: p.slug, title: pick(p, "title", locale) }))}
        zones={toZoneInfo(zones, locale)}
        exchangeDays={s.exchangeDays}
        settings={settings}
      />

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
      <AddToCartFeedbackHost />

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
