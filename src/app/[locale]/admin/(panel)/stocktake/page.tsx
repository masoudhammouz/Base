import { asc } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { db, schema } from "@/db";
import { requirePageUser } from "@/lib/auth";
import { tr } from "@/lib/t";
import { pick } from "@/lib/localized";
import { productImg } from "@/lib/images";
import { formatDate } from "@/lib/utils";
import { filtersQuery, getOpenSession, listProducts, listSessions, parseFilters, sessionProgress, todayLocal } from "@/lib/stocktake";
import { Link } from "@/i18n/navigation";
import { Badge, Card, EmptyState, PageHeader, Pagination } from "@/components/ui";
import { CloseSessionForm, StartSessionForm, UndoButton } from "./controls";

const PER_PAGE = 60;

export default async function StocktakePage({ params, searchParams }: PageProps<"/[locale]/admin/stocktake">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePageUser(locale, "staff");
  const t = tr(locale);
  const sp = await searchParams;
  const session = await getOpenSession();

  if (!session) {
    const past = await listSessions();
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader title={t("الجرد", "Stocktake")} subtitle={t("عدّ البضاعة بإيدك وصحّح الكميات بكبسة", "Count stock by hand and fix quantities with a tap")} />
        <Card>
          <StartSessionForm defaultName={t(`جرد ${todayLocal()}`, `Stocktake ${todayLocal()}`)} />
        </Card>
        <section>
          <h2 className="mb-3 font-semibold">{t("جرود سابقة", "Past stocktakes")}</h2>
          {past.length === 0 ? (
            <EmptyState>{t("لسا ما في جرود", "No stocktakes yet")}</EmptyState>
          ) : (
            <ul className="divide-y overflow-hidden rounded-2xl border bg-white">
              {past.map(({ s, user, checked, moves }) => (
                <li key={s.id}>
                  <Link href={`/admin/stocktake/session/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-neutral-50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.name}</p>
                      <p className="text-xs text-neutral-500">
                        {formatDate(s.startedAt, locale)}
                        {user ? ` · ${user}` : ""}
                      </p>
                    </div>
                    <span className="text-xs text-neutral-500">
                      {checked} {t("منتج", "products")} · {moves} {t("حركة", "moves")}
                    </span>
                    <Badge color={s.status === "open" ? "green" : "gray"}>{s.status === "open" ? t("مفتوح", "Open") : t("مسكّر", "Closed")}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  const f = parseFilters(sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const [{ rows, total }, progress, categories] = await Promise.all([
    listProducts(session.id, f, locale, PER_PAGE, (page - 1) * PER_PAGE),
    sessionProgress(session.id),
    db.select().from(schema.categories).orderBy(asc(schema.categories.parentId), asc(schema.categories.sortOrder)),
  ]);
  const pct = progress.total ? Math.round((progress.checked / progress.total) * 100) : 0;
  const q = filtersQuery(f);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="rounded-2xl border bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold">{session.name}</h1>
            <p className="text-sm text-neutral-600">
              {t(`انعد ${progress.checked} من ${progress.total} منتج`, `${progress.checked} of ${progress.total} products counted`)}
            </p>
          </div>
          <Link href={`/admin/stocktake/session/${session.id}`} className="link text-sm">
            {t("الملخص", "Summary")}
          </Link>
        </div>
        <div className="my-3 h-2 overflow-hidden rounded-full bg-neutral-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-green-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <UndoButton sessionId={session.id} />
          <CloseSessionForm sessionId={session.id} />
        </div>
      </div>

      <form className="flex flex-wrap gap-2">
        <input
          name="q"
          type="search"
          defaultValue={f.q}
          placeholder={t("اسم، SKU، لاعب، لون…", "Name, SKU, player, color…")}
          className="input min-h-12 min-w-0 flex-[1_1_100%] text-base sm:flex-1"
        />
        <select name="category" defaultValue={f.category ?? ""} className="input min-h-12 min-w-0 flex-1 sm:max-w-[200px]">
          <option value="">{t("كل التصنيفات", "All categories")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.parentId ? "— " : ""}
              {pick(c, "name", locale)}
            </option>
          ))}
        </select>
        <label className="flex min-h-12 items-center gap-2 rounded-lg border bg-white px-3 text-sm">
          <input type="checkbox" name="todo" value="1" defaultChecked={f.todo} className="h-5 w-5" />
          {t("لسا ما انعدّ بس", "Not counted only")}
        </label>
        <button className="btn-secondary min-h-12">{t("عرض", "Show")}</button>
      </form>

      {rows.length === 0 ? (
        <EmptyState>{f.todo ? t("كل المنتجات انعدّت 🎉", "Everything is counted 🎉") : t("ما في نتائج", "Nothing found")}</EmptyState>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-white">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/stocktake/${r.id}${q}`} className="flex min-h-16 items-center gap-3 px-3 py-2 hover:bg-neutral-50 active:bg-neutral-100">
                {r.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={productImg(r.image, 96)} alt="" loading="lazy" className="h-12 w-9 shrink-0 rounded-lg bg-neutral-100 object-cover" />
                ) : (
                  <span className="h-12 w-9 shrink-0 rounded-lg bg-neutral-100" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{pick(r, "name", locale)}</p>
                  <p className="flex items-center gap-1.5 text-xs text-neutral-500">
                    {r.variants} {t("متغير", "variants")}
                    {r.status === "draft" && <Badge>{t("مسودة", "Draft")}</Badge>}
                    {r.diff !== 0 && (
                      <span dir="ltr" className={`font-bold ${r.diff > 0 ? "text-green-700" : "text-red-600"}`}>
                        {r.diff > 0 ? `+${r.diff}` : `−${Math.abs(r.diff)}`}
                      </span>
                    )}
                  </p>
                </div>
                <span className="text-lg font-bold tabular-nums">{r.stock}</span>
                <span
                  aria-label={r.checked ? t("انعدّ", "Counted") : t("لسا", "Not yet")}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm ${r.checked ? "bg-green-500 text-white" : "border-2 border-dashed border-neutral-300"}`}
                >
                  {r.checked ? "✓" : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={page}
        pages={Math.ceil(total / PER_PAGE)}
        makeHref={(p) => `/admin/stocktake${filtersQuery(f, { page: String(p) })}`}
        t={t}
      />
    </div>
  );
}
