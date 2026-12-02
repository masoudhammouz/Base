import "server-only";
import { and, inArray, isNotNull, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { escapeHtml, sendEmail } from "./email";
import { getSettings } from "./settings";

/**
 * Called when variants come back in stock. Customers who left an email get
 * an email automatically; phone-only requests appear in the admin list with
 * a WhatsApp button.
 */
export async function notifyBackInStock(variantIds: number[]) {
  if (!variantIds.length) return;
  const reqs = await db.query.backInStockRequests.findMany({
    where: and(
      inArray(schema.backInStockRequests.variantId, variantIds),
      isNull(schema.backInStockRequests.notifiedAt),
      isNotNull(schema.backInStockRequests.email),
    ),
    with: { variant: { with: { product: true } } },
  });
  if (!reqs.length) return;
  const s = await getSettings();
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  for (const r of reqs) {
    const p = r.variant.product;
    const ok = await sendEmail(
      r.email!,
      `${p.nameAr} رجع متوفر | ${s.storeNameAr}`,
      `<div dir="rtl" style="font-family:sans-serif"><p>المنتج <b>${escapeHtml(p.nameAr)}</b> اللي طلبت نخبرك عنه رجع متوفر.</p>
       <p><a href="${escapeHtml(`${site}/ar/products/${encodeURIComponent(p.slug)}`)}">اطلبه الآن</a></p></div>`,
    );
    if (ok) {
      await db
        .update(schema.backInStockRequests)
        .set({ notifiedAt: new Date() })
        .where(inArray(schema.backInStockRequests.id, [r.id]));
    }
  }
}
