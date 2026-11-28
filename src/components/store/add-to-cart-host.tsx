"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { AddToCartFeedback } from "@/custom/AddToCartFeedback";
import { useCart, type CartAddEvent } from "./cart";

/** Visible element marked `data-cart-icon` (custom headers keep that attribute on their cart link). */
function findCartIcon(): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>("[data-cart-icon]"));
  return all.find((el) => el.getClientRects().length > 0) ?? all[0] ?? null;
}

/** Mounts the store's AddToCartFeedback slot once per successful add. */
export function AddToCartFeedbackHost() {
  const locale = useLocale();
  const { lastAdd } = useCart();
  const [shown, setShown] = useState<{ ev: CartAddEvent; icon: HTMLElement | null } | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the feedback after each add
    if (lastAdd) setShown({ ev: lastAdd, icon: findCartIcon() });
  }, [lastAdd]);

  const onDone = useCallback(() => setShown(null), []);
  if (!shown) return null;
  return (
    <AddToCartFeedback
      key={shown.ev.at}
      locale={locale}
      item={shown.ev.item}
      qty={shown.ev.qty}
      sourceRect={shown.ev.sourceRect}
      cartIcon={shown.icon}
      onDone={onDone}
    />
  );
}
