"use client";

/**
 * Admin → product → images: reorder, make main, link to a color, delete.
 * Built for phones: every control is ≥ 44 px, the color select saves on
 * change (16 px text, so iOS doesn't zoom), and every action shows feedback —
 * the card dims with "Saving…" right away (optimistic order), then
 * "✓ Saved" or the error. Buttons are disabled while an action runs, so a
 * double tap can't fire twice. The order is saved in the DB (sortOrder) and
 * survives a reload; the first image is the main one.
 */
import { useOptimistic, useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { useT } from "@/lib/use-t";
import { img } from "@/lib/images";
import { moveProductImage, removeProductImage, setProductImageColor, type ImageActionResult } from "./actions";

type Img = { id: number; url: string; attributeValueId: number | null };
type Op = { type: "move"; id: number; to: "up" | "down" | "first" } | { type: "color"; id: number; value: number | null } | { type: "remove"; id: number };

function apply(list: Img[], op: Op): Img[] {
  const i = list.findIndex((x) => x.id === op.id);
  if (i < 0) return list;
  const next = [...list];
  if (op.type === "remove") next.splice(i, 1);
  else if (op.type === "color") next[i] = { ...next[i], attributeValueId: op.value };
  else if (op.to === "first") next.unshift(...next.splice(i, 1));
  else {
    const j = op.to === "up" ? i - 1 : i + 1;
    if (j >= 0 && j < next.length) [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export function ImagesManager({ productId, images, colors }: { productId: number; images: Img[]; colors: { id: number; label: string }[] | null }) {
  const t = useT();
  const rtl = useLocale() === "ar";
  const [list, optimistic] = useOptimistic(images, apply);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const run = (op: Op, call: () => Promise<ImageActionResult>, done: string) => {
    setBusyId(op.id);
    setStatus(null);
    start(async () => {
      optimistic(op);
      let res: ImageActionResult;
      try {
        res = await call();
      } catch {
        res = { ok: false, message: t("ما قدرنا نوصل للسيرفر، تأكد من النت وجرّب كمان مرة", "Couldn't reach the server — check your connection and try again") };
      }
      setBusyId(null);
      setStatus(res.ok ? { ok: true, text: done } : { ok: false, text: res.message });
      if (res.ok) setTimeout(() => setStatus((s) => (s?.ok ? null : s)), 2500);
    });
  };

  if (list.length === 0) return null;
  const btn =
    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-neutral-300 bg-white px-2 text-base transition active:scale-95 disabled:opacity-40";

  return (
    <div className="mt-4 space-y-3">
      <p role="status" aria-live="polite" className={`min-h-6 text-sm font-medium ${status ? (status.ok ? "text-green-700" : "text-red-600") : "text-neutral-500"}`}>
        {pending ? t("جارٍ الحفظ…", "Saving…") : status ? (status.ok ? `✓ ${status.text}` : `⚠ ${status.text}`) : t("أول صورة هي الرئيسية.", "The first image is the main one.")}
      </p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {list.map((im, i) => {
          const busy = busyId === im.id;
          return (
            <li key={im.id} className={`relative space-y-2 rounded-xl border bg-white p-2 transition ${busy ? "opacity-60" : ""}`} aria-busy={busy}>
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img(im.url, 320)} alt="" width={240} height={320} className="aspect-[3/4] w-full rounded-lg bg-neutral-100 object-cover" />
                <span className="absolute start-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-xs font-bold text-white">{i + 1}</span>
                {i === 0 && <span className="absolute end-1.5 top-1.5 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-white">{t("الرئيسية", "Main")}</span>}
                {busy && <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/50 text-sm font-bold">{t("جارٍ الحفظ…", "Saving…")}</span>}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  className={btn}
                  disabled={pending || i === 0}
                  aria-label={t("قدّمها", "Move earlier")}
                  onClick={() => run({ type: "move", id: im.id, to: "up" }, () => moveProductImage({ productId, imageId: im.id, to: "up" }), t("انحفظ الترتيب", "Order saved"))}
                >
                  {rtl ? "→" : "←"}
                </button>
                <button
                  type="button"
                  className={btn}
                  disabled={pending || i === list.length - 1}
                  aria-label={t("أخّرها", "Move later")}
                  onClick={() => run({ type: "move", id: im.id, to: "down" }, () => moveProductImage({ productId, imageId: im.id, to: "down" }), t("انحفظ الترتيب", "Order saved"))}
                >
                  {rtl ? "←" : "→"}
                </button>
              </div>

              {i > 0 && (
                <button
                  type="button"
                  className={`${btn} w-full text-sm font-medium`}
                  disabled={pending}
                  onClick={() => run({ type: "move", id: im.id, to: "first" }, () => moveProductImage({ productId, imageId: im.id, to: "first" }), t("صارت الصورة الرئيسية", "Now the main image"))}
                >
                  ★ {t("خليها الرئيسية", "Make main")}
                </button>
              )}

              {colors && (
                <label className="block">
                  <span className="sr-only">{t("اللون", "Color")}</span>
                  <select
                    value={im.attributeValueId ?? ""}
                    disabled={pending}
                    onChange={(e) => {
                      const value = e.target.value ? Number(e.target.value) : null;
                      run({ type: "color", id: im.id, value }, () => setProductImageColor({ productId, imageId: im.id, attributeValueId: value }), t("انحفظ اللون", "Color saved"));
                    }}
                    className="input min-h-11 text-base"
                  >
                    <option value="">{t("كل الألوان", "All colors")}</option>
                    {colors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <button
                type="button"
                className={`${btn} w-full border-red-300 text-sm text-red-600`}
                disabled={pending}
                onClick={() => {
                  if (!window.confirm(t("حذف الصورة؟", "Delete image?"))) return;
                  run({ type: "remove", id: im.id }, () => removeProductImage({ productId, imageId: im.id }), t("انحذفت الصورة", "Image deleted"));
                }}
              >
                {t("حذف", "Delete")}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
