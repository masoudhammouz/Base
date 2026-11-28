"use client";

import { useEffect } from "react";
import { Link } from "@/i18n/navigation";
import type { AddToCartFeedbackProps, EmptyCartProps, LoaderProps } from "@/core/custom-types";
import { tr } from "@/lib/t";

/** Base "added to cart" toast (default of src/custom/AddToCartFeedback.tsx). */
export function DefaultAddToCartFeedback({ locale, onDone }: AddToCartFeedbackProps) {
  const t = tr(locale);
  useEffect(() => {
    const id = setTimeout(onDone, 3500);
    return () => clearTimeout(id);
  }, [onDone]);
  return (
    <div role="status" className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-neutral-900 px-4 py-3 text-sm text-white shadow-lg sm:bottom-6">
      <span>✓ {t("انضاف للسلة", "Added to cart")}</span>
      <Link href="/cart" className="font-bold underline underline-offset-2">
        {t("عرض السلة", "View cart")}
      </Link>
    </div>
  );
}

/** Base empty cart (default of src/custom/EmptyCart.tsx). */
export function DefaultEmptyCart({ locale }: EmptyCartProps) {
  const t = tr(locale);
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-5xl">🛍️</p>
      <p className="text-neutral-600">{t("السلة فاضية", "Your cart is empty")}</p>
      <Link href="/shop" className="btn-primary">
        {t("تسوّق الآن", "Start shopping")}
      </Link>
    </div>
  );
}

/** Base loading placeholder (default of src/custom/Loader.tsx). */
export function DefaultLoader({ size = "sm" }: LoaderProps) {
  return <div className={`${size === "md" ? "h-60" : "h-40"} animate-pulse rounded-2xl bg-neutral-100`} />;
}
