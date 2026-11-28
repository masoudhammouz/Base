import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getSettings } from "@/lib/settings";
import { pick } from "@/lib/localized";
import { LanguageSwitcher } from "@/components/language-switcher";

// Temporary storefront home — replaced in the "Storefront" phase.
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("store");
  const s = await getSettings();
  const name = pick(s, "storeName", locale);
  const tagline = pick(s, "tagline", locale);

  return (
    <main className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b px-6 py-4">
        <div className="flex items-center gap-3">
          {s.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={s.logoUrl} alt={name} className="h-10 w-auto" />
          ) : (
            <span className="text-xl font-bold text-primary">{name}</span>
          )}
        </div>
        <Suspense>
          <LanguageSwitcher />
        </Suspense>
      </header>

      <section className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-3xl font-bold text-primary md:text-5xl">{t("welcome", { name })}</h1>
        {tagline && <p className="text-lg text-neutral-600">{tagline}</p>}
        <p className="rounded-full bg-accent/10 px-4 py-1 text-sm text-accent">{t("comingSoon")}</p>
      </section>

      {(s.phone || s.whatsapp || s.instagramUrl) && (
        <footer className="flex flex-wrap items-center justify-center gap-4 border-t px-6 py-4 text-sm text-neutral-600">
          <span className="font-medium">{t("contactUs")}:</span>
          {s.phone && <a href={`tel:${s.phone}`} dir="ltr">{s.phone}</a>}
          {s.whatsapp && <a href={`https://wa.me/${s.whatsapp.replace(/\D/g, "")}`}>WhatsApp</a>}
          {s.instagramUrl && <a href={s.instagramUrl}>Instagram</a>}
        </footer>
      )}
    </main>
  );
}
