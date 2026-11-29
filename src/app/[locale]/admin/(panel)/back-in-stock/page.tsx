import { desc, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser, requireUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { variantLabel } from "@/lib/variants";
import { formatDate, waLink } from "@/lib/utils";
import { getSettings } from "@/lib/settings";
import { ActionForm } from "@/components/form";
import { Badge, EmptyState, PageHeader, Table, Td } from "@/components/ui";

async function markNotified(fd: FormData) {
  "use server";
  await requireUser("staff");
  await db.update(schema.backInStockRequests).set({ notifiedAt: new Date() }).where(eq(schema.backInStockRequests.id, Number(fd.get("id"))));
  revalidatePath("/[locale]/admin/(panel)/back-in-stock", "page");
}

export default async function BackInStockPage({ params }: PageProps<"/[locale]/admin/back-in-stock">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "staff");
  const t = tr(locale);
  const s = await getSettings();
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";

  const reqs = await db.query.backInStockRequests.findMany({
    where: isNull(schema.backInStockRequests.notifiedAt),
    orderBy: [desc(schema.backInStockRequests.createdAt)],
    limit: 300,
    with: { variant: { with: { product: true, options: { with: { value: { with: { attribute: true } } } } } } },
  });
  const ready = reqs.filter((r) => r.variant.stockQuantity > 0);
  const waiting = reqs.filter((r) => r.variant.stockQuantity === 0);

  const table = (list: typeof reqs, isReady: boolean) => (
    <Table head={[t("المنتج", "Product"), t("التواصل", "Contact"), t("التاريخ", "Date"), ""]}>
      {list.map((r) => {
        const name = pick(r.variant.product, "name", locale);
        const label = variantLabel(r.variant.options, locale);
        const msg = `${t("مرحبا! المنتج اللي طلبت نخبرك عنه رجع متوفر", "Hi! The item you asked about is back in stock")}: ${name} (${label})\n${site}/${locale}/products/${r.variant.product.slug}\n${pick(s, "storeName", locale)}`;
        return (
          <tr key={r.id}>
            <Td>
              <span className="font-medium">{name}</span>
              <span className="block text-xs text-neutral-500">{label}</span>
            </Td>
            <Td>
              <span dir="ltr">{r.phone ?? r.email}</span>
            </Td>
            <Td className="text-xs text-neutral-500">{formatDate(r.createdAt, locale)}</Td>
            <Td>
              {isReady ? (
                <div className="flex items-center gap-2">
                  {r.phone && (
                    <a href={waLink(r.phone, msg)} target="_blank" className="btn-primary px-3 py-1 text-xs">
                      {t("ابعت واتساب", "Send WhatsApp")}
                    </a>
                  )}
                  <ActionForm action={markNotified}>
                    <input type="hidden" name="id" value={r.id} />
                    <button className="btn-secondary px-3 py-1 text-xs">{t("تم التبليغ", "Mark notified")}</button>
                  </ActionForm>
                </div>
              ) : (
                <Badge>{t("لسا خلصان", "Still out")}</Badge>
              )}
            </Td>
          </tr>
        );
      })}
    </Table>
  );

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={t("طلبات «خبّرني لما يتوفر»", "Back-in-stock requests")} />
      {reqs.length === 0 && <EmptyState>{t("ما في طلبات", "No requests")}</EmptyState>}
      {ready.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-semibold text-green-700">{t("رجعت متوفرة — بلّغ الزبائن", "Back in stock — notify customers")}</h2>
          {table(ready, true)}
        </div>
      )}
      {waiting.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-semibold">{t("بانتظار التوفر", "Waiting")}</h2>
          {table(waiting, false)}
        </div>
      )}
    </div>
  );
}
