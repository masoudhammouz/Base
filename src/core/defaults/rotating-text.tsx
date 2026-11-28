"use client";

import { useEffect, useState } from "react";

/** Shows one message at a time, switching every few seconds (pauses for reduced motion). */
export function RotatingText({ items, intervalMs = 4000 }: { items: string[]; intervalMs?: number }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (items.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((n) => (n + 1) % items.length), intervalMs);
    return () => clearInterval(id);
  }, [items.length, intervalMs]);
  return (
    <span key={i} aria-live="polite" className="inline-block animate-[fadein_.4s_ease-out]">
      {items[i % items.length]}
    </span>
  );
}
