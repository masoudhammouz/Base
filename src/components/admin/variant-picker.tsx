"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { useT } from "@/lib/use-t";
import { productImg } from "@/lib/images";
import { searchVariants, type VariantHit } from "@/app/[locale]/admin/(panel)/variant-search";

/** Type-ahead search over product variants. */
export function VariantPicker({ onPick, showStock = true }: { onPick: (v: VariantHit) => void; showStock?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<VariantHit[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!q.trim()) return;
    const id = setTimeout(async () => {
      setHits(await searchVariants(q));
      setOpen(true);
    }, 250);
    return () => clearTimeout(id);
  }, [q]);

  return (
    <div className="relative">
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          if (!e.target.value.trim()) setHits([]);
        }}
        onFocus={() => hits.length && setOpen(true)}
        placeholder={t("ابحث عن منتج بالاسم أو SKU…", "Search product name or SKU…")}
        className="input"
      />
      {open && q.trim() && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-xl border bg-white shadow-lg">
          {hits.length === 0 ? (
            <p className="p-3 text-sm text-neutral-500">{t("ما في نتائج", "No results")}</p>
          ) : (
            hits.map((h) => (
              <button
                type="button"
                key={h.id}
                onClick={() => {
                  onPick(h);
                  setOpen(false);
                  setQ("");
                  setHits([]);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-start text-sm hover:bg-neutral-50"
              >
                {h.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={productImg(h.image, 80)} alt="" className="h-12 w-9 rounded bg-neutral-100 object-cover" />
                ) : (
                  <span className="h-12 w-9 rounded bg-neutral-100" />
                )}
                <span className="flex-1">
                  <span className="block font-medium">{locale === "ar" ? h.nameAr : h.nameEn}</span>
                  <span className="text-xs text-neutral-500">
                    {locale === "ar" ? h.labelAr : h.labelEn} · <span dir="ltr">{h.sku}</span>
                  </span>
                </span>
                {showStock && <span className={`text-xs ${h.stock === 0 ? "text-red-600" : "text-neutral-500"}`}>{h.stock}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
