"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type CartItem = {
  variantId: number;
  qty: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  /** Hebrew name (/he; missing on carts saved before Hebrew, or when empty → Arabic). */
  nameHe?: string | null;
  labelAr: string;
  labelEn: string;
  /** Unit price charged (after an automatic sale). */
  price: string;
  /** Regular unit price (missing on carts saved before sales existed). */
  regularPrice?: string;
  image: string | null;
  max: number;
  /** Size the size assistant recommended for this product (analytics on the order item). */
  sizeRecommended?: string;
};

/** The last successful add (for AddToCartFeedback). */
export type CartAddEvent = { at: number; item: Omit<CartItem, "qty">; qty: number; sourceRect: DOMRect | null };

type CartCtx = {
  items: CartItem[];
  count: number;
  ready: boolean;
  add: (item: Omit<CartItem, "qty">, qty?: number, opts?: { sourceRect?: DOMRect | null }) => void;
  setQty: (variantId: number, qty: number) => void;
  remove: (variantId: number) => void;
  replace: (items: CartItem[]) => void;
  clear: () => void;
  lastAdded: number;
  lastAdd: CartAddEvent | null;
};

const Ctx = createContext<CartCtx | null>(null);
const KEY = "cart_v1";

function load(): CartItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as CartItem[]) : [];
    return Array.isArray(parsed) ? parsed.filter((i) => i && i.variantId && i.qty > 0) : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [lastAdd, setLastAdd] = useState<CartAddEvent | null>(null);
  const lastAdded = lastAdd?.at ?? 0;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage once on mount
    setItems(load());
    setReady(true);
    const onStorage = (e: StorageEvent) => e.key === KEY && setItems(load());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* storage full / private mode */
    }
  }, [items, ready]);

  const add = useCallback((item: Omit<CartItem, "qty">, qty = 1, opts?: { sourceRect?: DOMRect | null }) => {
    setItems((cur) => {
      const found = cur.find((i) => i.variantId === item.variantId);
      if (found) return cur.map((i) => (i.variantId === item.variantId ? { ...i, ...item, qty: Math.min(item.max, i.qty + qty) } : i));
      return [...cur, { ...item, qty: Math.min(item.max, qty) }];
    });
    setLastAdd({ at: Date.now(), item, qty, sourceRect: opts?.sourceRect ?? null });
  }, []);
  const setQty = useCallback(
    (variantId: number, qty: number) =>
      setItems((cur) => cur.map((i) => (i.variantId === variantId ? { ...i, qty: Math.max(1, Math.min(i.max || 99, qty)) } : i))),
    [],
  );
  const remove = useCallback((variantId: number) => setItems((cur) => cur.filter((i) => i.variantId !== variantId)), []);
  const replace = useCallback((next: CartItem[]) => setItems(next), []);
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo(
    () => ({ items, count: items.reduce((s, i) => s + i.qty, 0), ready, add, setQty, remove, replace, clear, lastAdded, lastAdd }),
    [items, ready, add, setQty, remove, replace, clear, lastAdded, lastAdd],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart outside CartProvider");
  return c;
}

export function CartCount() {
  const { count, ready } = useCart();
  if (!ready || count === 0) return null;
  return (
    <span className="absolute -end-1.5 -top-1.5 flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-white">
      {count}
    </span>
  );
}
