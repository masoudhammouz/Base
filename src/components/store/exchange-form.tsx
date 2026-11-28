import { requestExchange } from "@/app/[locale]/(store)/actions";
import { tr } from "@/lib/t";

export function ExchangeForm({ orderNumber, locale, token }: { orderNumber: number; locale: string; token?: string }) {
  const t = tr(locale);
  return (
    <form action={requestExchange} className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-5">
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <input type="hidden" name="locale" value={locale} />
      {token && <input type="hidden" name="t" value={token} />}
      <p className="font-semibold">🔁 {t("بدك تبدّل المقاس؟", "Need a different size?")}</p>
      <p className="text-sm text-neutral-600">{t("اكتب شو بدك تبدّل ولأي مقاس. توصيل التبديل على الزبون.", "Tell us what to exchange and for which size. Exchange delivery is paid by the customer.")}</p>
      <textarea name="note" required minLength={3} rows={2} className="input" placeholder={t("مثلاً: بدي الهودي الأسود مقاس L بدل M", "e.g. Black hoodie in L instead of M")} />
      <button className="btn-primary">{t("أرسل طلب التبديل", "Send exchange request")}</button>
    </form>
  );
}
