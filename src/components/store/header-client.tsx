"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useT } from "@/lib/use-t";
import { img } from "@/lib/images";
import type { CategoryNode } from "@/lib/catalog";
import { searchSuggest } from "@/app/[locale]/(store)/actions";
import { CartCount, useCart } from "./cart";

const Icon = {
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
    </>
  ),
  bag: (
    <>
      <path d="M5 8h14l-1 13H6L5 8Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
};

export function Svg({ name, className = "size-6" }: { name: keyof typeof Icon; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {Icon[name]}
    </svg>
  );
}

export function HeaderActions() {
  const t = useT();
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <div className="flex items-center gap-1 sm:gap-2">
      <button type="button" onClick={() => setSearchOpen(true)} className="rounded-full p-2 hover:bg-neutral-100" aria-label={t("بحث", "Search")}>
        <Svg name="search" />
      </button>
      <Link href="/account" className="hidden rounded-full p-2 hover:bg-neutral-100 sm:block" aria-label={t("حسابي", "Account")}>
        <Svg name="user" />
      </Link>
      <Link href="/cart" className="relative rounded-full p-2 hover:bg-neutral-100" aria-label={t("السلة", "Cart")}>
        <Svg name="bag" />
        <CartCount />
      </Link>
      {searchOpen && <SearchOverlay onClose={() => setSearchOpen(false)} />}
    </div>
  );
}

function SearchOverlay({ onClose }: { onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Awaited<ReturnType<typeof searchSuggest>>>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const id = setTimeout(async () => setHits(await searchSuggest(q)), 200);
    return () => clearTimeout(id);
  }, [q]);

  return (
    <div className="fixed inset-0 z-50 bg-black/40" onClick={onClose}>
      <div className="mx-auto mt-0 max-w-2xl bg-white p-4 shadow-xl sm:mt-16 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) {
              router.push(`/shop?q=${encodeURIComponent(q.trim())}`);
              onClose();
            }
          }}
          className="flex items-center gap-2"
        >
          <Svg name="search" className="size-5 text-neutral-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (e.target.value.trim().length < 2) setHits([]);
            }}
            placeholder={t("شو بتدوّر؟", "What are you looking for?")}
            className="flex-1 py-2 text-base outline-none"
            enterKeyHint="search"
          />
          <button type="button" onClick={onClose} aria-label={t("إغلاق", "Close")} className="p-1">
            <Svg name="close" className="size-5" />
          </button>
        </form>
        {hits.length > 0 && (
          <ul className="mt-3 divide-y border-t">
            {hits.map((h) => (
              <li key={h.slug}>
                <Link href={`/products/${h.slug}`} onClick={onClose} className="flex items-center gap-3 py-2 hover:bg-neutral-50">
                  {h.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img(h.image, 96)} alt="" className="h-14 w-11 rounded object-cover" />
                  ) : (
                    <span className="h-14 w-11 rounded bg-neutral-100" />
                  )}
                  <span className="text-sm">{locale === "ar" ? h.nameAr : h.nameEn}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function MobileMenu({ tree, storeName, showSale = false }: { tree: CategoryNode[]; storeName: string; showSale?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const name = (c: CategoryNode) => (locale === "ar" ? c.nameAr : c.nameEn);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- close the drawer after navigation
  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOpen(true)} className="rounded-full p-2 hover:bg-neutral-100" aria-label={t("القائمة", "Menu")}>
        <Svg name="menu" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <nav className="relative flex h-full w-[82%] max-w-sm flex-col overflow-y-auto bg-white">
            <div className="flex items-center justify-between border-b p-4">
              <span className="font-bold text-primary">{storeName}</span>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("إغلاق", "Close")}>
                <Svg name="close" />
              </button>
            </div>
            <div className="flex-1 p-2">
              <Link href="/shop" className="block rounded-lg px-3 py-3 font-medium hover:bg-neutral-50">
                {t("كل المنتجات", "All products")}
              </Link>
              {showSale && (
                <Link href="/sale" className="block rounded-lg px-3 py-3 font-medium text-accent hover:bg-neutral-50">
                  {t("العروض", "Sale")}
                </Link>
              )}
              {tree.map((c) => (
                <details key={c.id} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-3 font-medium hover:bg-neutral-50">
                    <Link href={`/c/${c.slug}`}>{name(c)}</Link>
                    {c.children.length > 0 && <span className="text-neutral-400 transition group-open:rotate-180">⌄</span>}
                  </summary>
                  {c.children.map((ch) => (
                    <Link key={ch.id} href={`/c/${ch.slug}`} className="block rounded-lg px-6 py-2 text-sm text-neutral-600 hover:bg-neutral-50">
                      {name(ch)}
                    </Link>
                  ))}
                </details>
              ))}
            </div>
            <div className="border-t p-4">
              <Link href="/account" className="flex items-center gap-2 text-sm">
                <Svg name="user" className="size-5" /> {t("حسابي", "My account")}
              </Link>
              <Link href="/track" className="mt-3 block text-sm">
                {t("تتبع طلبك", "Track your order")}
              </Link>
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}

/** Small toast after adding to cart. */
export function CartToast() {
  const t = useT();
  const { lastAdded } = useCart();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!lastAdded) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show toast for a moment after each add
    setVisible(true);
    const id = setTimeout(() => setVisible(false), 3500);
    return () => clearTimeout(id);
  }, [lastAdded]);
  if (!visible) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-neutral-900 px-4 py-3 text-sm text-white shadow-lg sm:bottom-6">
      <span>✓ {t("انضاف للسلة", "Added to cart")}</span>
      <Link href="/cart" className="font-bold underline underline-offset-2">
        {t("عرض السلة", "View cart")}
      </Link>
    </div>
  );
}
