"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/use-t";

/**
 * Same shape as BostaLocation in src/lib/bosta/checkout.ts, plus English display
 * names on /en and /he (src/lib/bosta/names-en.ts; null → the Arabic name).
 * Display only: the order still gets the id, and the server sets the Arabic names.
 */
export type PickerLocation = { id: number; areaId: number; name: string; areaName: string; zoneId: number; nameEn?: string | null; areaNameEn?: string | null };

/** The names to show: English when the page passed them, else Arabic. */
const shown = (l: PickerLocation) => ({ sub: l.nameEn || l.name, area: l.areaNameEn || l.areaName });

const MAX_RESULTS = 50;

/** Arabic-friendly search key: no diacritics/tatweel, أإآٱ→ا, ة→ه, ى/ئ→ي, ؤ→و, lower case, single spaces. */
function norm(s: string) {
  return s
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ىئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .toLowerCase()
    .replace(/['’ʼ`]/g, "")
    .replace(/[\s\-–_,.]+/g, " ")
    .trim();
}

/**
 * "Full address" for Bosta checkout: one searchable list of Bosta sub-areas,
 * shown as "sub-area – area". Filtering runs in the browser (≈640 short rows).
 */
export function BostaLocationPicker({
  locations,
  value,
  onChange,
  invalid,
  describedBy,
  inputId,
}: {
  locations: PickerLocation[];
  value: number | null;
  onChange: (loc: PickerLocation | null) => void;
  invalid?: boolean;
  describedBy?: string;
  inputId: string;
}) {
  const t = useT();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Search matches the shown (English) names and the Arabic ones.
  const indexed = useMemo(
    () =>
      locations.map((l) => {
        const s = shown(l);
        return { l, sub: norm(s.sub), subAr: norm(l.name), all: `${norm(s.sub)} ${norm(s.area)} ${norm(l.name)} ${norm(l.areaName)}` };
      }),
    [locations],
  );
  const selected = value ? locations.find((l) => l.id === value) ?? null : null;

  const results = useMemo(() => {
    const q = norm(query);
    if (!q) return indexed.slice(0, MAX_RESULTS).map((x) => x.l);
    const words = q.split(" ");
    const hits: { l: PickerLocation; rank: number }[] = [];
    for (const x of indexed) {
      if (!words.every((w) => x.all.includes(w))) continue;
      // Best first: sub-area starts with the query, a word of it does, it contains it, then area matches.
      const rank = x.sub.startsWith(q) || x.subAr.startsWith(q) ? 0 : x.sub.includes(` ${q}`) || x.subAr.includes(` ${q}`) ? 1 : x.sub.includes(q) || x.subAr.includes(q) ? 2 : 3;
      hits.push({ l: x.l, rank });
    }
    hits.sort((a, b) => a.rank - b.rank || shown(a.l).sub.length - shown(b.l).sub.length);
    return hits.slice(0, MAX_RESULTS).map((h) => h.l);
  }, [indexed, query]);

  const choose = (l: PickerLocation) => {
    onChange(l);
    setOpen(false);
    setQuery("");
  };

  const move = (d: number) => {
    const n = Math.max(0, Math.min(results.length - 1, active + d));
    setActive(n);
    listRef.current?.children[n]?.scrollIntoView({ block: "nearest" });
  };

  if (selected && !open) {
    return (
      <div className={`flex items-center justify-between gap-3 rounded-ui border px-3 py-2 ${invalid ? "border-red-500" : "border-primary bg-primary/5"}`}>
        <span className="min-w-0 text-sm">
          <b className="break-words">{shown(selected).sub}</b>
          <span className="text-neutral-500"> – {shown(selected).area}</span>
        </span>
        <button
          type="button"
          className="min-h-11 shrink-0 px-2 text-sm font-medium text-primary underline"
          onClick={() => {
            setOpen(true);
            setActive(0);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
        >
          {t("تغيير", "Change")}
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${results[active].id}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) setOpen(true);
            else move(1);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            move(-1);
          } else if (e.key === "Enter") {
            if (open && results[active]) {
              e.preventDefault();
              choose(results[active]);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        autoComplete="off"
        enterKeyHint="search"
        placeholder={t("ابحث عن مدينتك أو بلدتك أو قريتك", "Search your city, town or village")}
        // 16px text: iPhones zoom into smaller inputs.
        className={`input text-base ${invalid ? "border-red-500 ring-2 ring-red-100" : ""}`}
      />
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          // Keep focus in the input while tapping an option (blur would close the list first).
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto overscroll-contain rounded-ui border bg-white shadow-lg"
        >
          {results.length ? (
            results.map((l, i) => (
              <li
                key={l.id}
                id={`${listId}-${l.id}`}
                role="option"
                aria-selected={i === active}
                onClick={() => choose(l)}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-11 cursor-pointer items-center px-3 py-2 text-sm ${i === active ? "bg-primary/10" : ""}`}
              >
                <span>
                  <b className="font-medium">{shown(l).sub}</b>
                  <span className="text-neutral-500"> – {shown(l).area}</span>
                </span>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-sm text-neutral-500">{t("ما لقينا هالاسم. جرّب اسم ثاني أو تواصل معنا.", "No match. Try another name or contact us.")}</li>
          )}
        </ul>
      )}
    </div>
  );
}
