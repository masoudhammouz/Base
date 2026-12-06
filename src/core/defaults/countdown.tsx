"use client";

import { useEffect, useState } from "react";
import type { ResolvedCountdown } from "@/lib/home-content";
import { useT } from "@/lib/use-t";
import { img } from "@/lib/images";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/** Live countdown to `countdown.endsAt`; hides itself when the time is up. */
export function Countdown({ countdown }: { countdown: ResolvedCountdown }) {
  const t = useT();
  const end = new Date(countdown.endsAt).getTime();
  // null until mounted, so server and browser render the same HTML.
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setLeft(end - Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [end]);

  if (left !== null && left <= 0) return null;
  const p = left === null ? null : parts(left);
  const cell = (v: number | undefined, ar: string, en: string, he: string) => (
    <div className="min-w-14 rounded-ui bg-white/15 px-2 py-2 text-center">
      <p className="text-2xl font-bold tabular-nums sm:text-3xl">{v === undefined ? "--" : String(v).padStart(2, "0")}</p>
      <p className="text-[11px] opacity-80">{t(ar, en, he)}</p>
    </div>
  );

  const body = (
    <div className="relative overflow-hidden rounded-card bg-primary text-white">
      {countdown.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img(countdown.image, 1400)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-40" />
      )}
      <div className="relative flex flex-col items-center gap-4 p-6 text-center sm:p-8">
        {countdown.title && <h2 className="text-xl font-bold sm:text-2xl">{countdown.title}</h2>}
        <div className="flex gap-2">
          {cell(p?.d, "يوم", "Days", "ימים")}
          {cell(p?.h, "ساعة", "Hours", "שעות")}
          {cell(p?.m, "دقيقة", "Min", "דקות")}
          {cell(p?.s, "ثانية", "Sec", "שניות")}
        </div>
      </div>
    </div>
  );
  return countdown.href ? (
    <a href={countdown.href} className="block">
      {body}
    </a>
  ) : (
    body
  );
}
