import type { Metadata } from "next";
import { localeAlternates } from "@/lib/seo";
import { setRequestLocale } from "next-intl/server";
import { tr } from "@/lib/t";
import { Listing } from "@/components/store/listing";

export async function generateMetadata({ params }: PageProps<"/[locale]/sale">): Promise<Metadata> {
  const { locale } = await params;
  return { title: tr(locale)("العروض", "Sale"), alternates: localeAlternates(locale, "/sale") };
}

/** Every product with a running automatic sale (manual "was" prices are not included). */
export default async function SalePage({ params, searchParams }: PageProps<"/[locale]/sale">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = tr(locale);
  return (
    <Listing
      title={t("العروض", "Sale")}
      sp={sp}
      basePath="/sale"
      locale={locale}
      onSale
      empty={t("ما في عروض هلأ. تابعنا، قريباً في عروض جديدة!", "No offers right now. Check back soon!")}
    />
  );
}
