"use client";

/**
 * Admin → product → images: upload several photos at once (or paste a URL).
 *
 * - Every selected file gets its own tile right away: thumbnail, progress
 *   bar, then ✓ or the error for that file. Up to 3 upload in parallel.
 * - When a batch has finished, the successful ones are saved in ONE call, in
 *   the order they were selected (the server appends them after the last
 *   image, under a row lock, so batches can't collide on sortOrder).
 * - A failed file keeps its tile with "Retry" / "Remove"; the others are
 *   saved anyway.
 * - The picker is opened natively by a <label> (no programmatic click()), and
 *   the File objects are kept until their upload is done: on iPhone, picked
 *   photos are temporary copies, so the input isn't cleared mid-upload.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/use-t";
import { uploadSigned, type UploadSignature } from "@/components/admin/image-input";
import { getUploadSignature } from "../upload-actions";
import { addProductImages } from "./actions";
import { withTimeout } from "@/lib/with-timeout";

type Item = {
  key: string;
  name: string;
  file: File;
  preview: string;
  status: "queued" | "uploading" | "saving" | "error";
  progress: number;
  url?: string;
  error?: string;
};

const PARALLEL = 3;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i;
let seq = 0;

export function ImagesUploader({ productId, canUpload }: { productId: number; canUpload: boolean }) {
  const t = useT();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const [savingUrl, setSavingUrl] = useState(false);
  const [, startRefresh] = useTransition();
  const active = useRef(0);

  // Thumbnails are object URLs: free them when a tile goes or the uploader unmounts.
  const previews = useRef(new Map<string, string>());
  useEffect(() => {
    const map = previews.current;
    return () => map.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const drop = (keys: string[]) => {
    for (const k of keys) {
      const u = previews.current.get(k);
      if (u) URL.revokeObjectURL(u);
      previews.current.delete(k);
    }
    setItems((list) => list.filter((i) => !keys.includes(i.key)));
  };

  const errText = (e: unknown) => {
    const m = e instanceof Error ? e.message : "";
    if (m === "network") return t("انقطع الاتصال، جرّب كمان مرة", "Connection lost, try again");
    if (m === "timeout") return t("طوّل الرفع كثير، جرّب كمان مرة", "Upload timed out, try again");
    if (/file size too large/i.test(m)) return t("الصورة أكبر من المسموح", "The image is too large");
    return m || t("فشل الرفع", "Upload failed");
  };

  /** Upload a batch (in parallel, max 3) and save the successful ones in selection order. */
  async function run(batch: Item[]) {
    if (!batch.length) return;
    active.current++;
    setNotice(null);
    let sig: UploadSignature | null = null;
    try {
      sig = await getUploadSignature(`products/${productId}`);
    } catch {
      /* handled below */
    }
    if (!sig) {
      batch.forEach((b) => patch(b.key, { status: "error", error: t("ما قدرنا نجهّز الرفع، جرّب كمان مرة", "Couldn't start the upload, try again") }));
      active.current--;
      return;
    }
    const signature = sig;
    const urls = new Map<string, string>();
    let next = 0;
    const worker = async () => {
      while (next < batch.length) {
        const it = batch[next++];
        if (it.url) {
          urls.set(it.key, it.url); // uploaded earlier, only the save failed
          continue;
        }
        patch(it.key, { status: "uploading", progress: 0, error: undefined });
        try {
          const u = await uploadSigned(it.file, signature, (p) => patch(it.key, { progress: p }));
          urls.set(it.key, u);
          patch(it.key, { status: "saving", progress: 1, url: u });
        } catch (e) {
          patch(it.key, { status: "error", error: errText(e) });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, batch.length) }, worker));

    const ok = batch.filter((b) => urls.has(b.key));
    const failed = batch.length - ok.length;
    if (ok.length) {
      let res: Awaited<ReturnType<typeof addProductImages>>;
      try {
        res = await withTimeout(addProductImages({ productId, urls: ok.map((b) => urls.get(b.key)!) }));
      } catch {
        res = { ok: false, message: t("ما قدرنا نوصل للسيرفر، تأكد من النت وجرّب كمان مرة", "Couldn't reach the server — check your connection and try again") };
      }
      if (res.ok) {
        // Refresh and remove the saved tiles in one transition, so each tile is
        // replaced by the saved image in the list below without a gap.
        startRefresh(() => {
          router.refresh();
          drop(ok.map((b) => b.key));
        });
      } else {
        ok.forEach((b) => patch(b.key, { status: "error", error: res.ok ? undefined : res.message }));
      }
      setNotice(
        res.ok
          ? {
              ok: failed === 0,
              text: failed
                ? t(`انضافت ${ok.length} صور، و${failed} ما انرفعت`, `${ok.length} added, ${failed} failed`)
                : t(`انضافت ${ok.length === 1 ? "الصورة" : `${ok.length} صور`}`, `${ok.length} image${ok.length === 1 ? "" : "s"} added`),
            }
          : { ok: false, text: res.message },
      );
    } else {
      setNotice({ ok: false, text: t("ما انرفعت ولا صورة", "No image was uploaded") });
    }
    active.current--;
    if (active.current === 0 && inputRef.current) inputRef.current.value = "";
  }

  function add(files: File[]) {
    if (!files.length) return;
    const fresh: Item[] = files.map((file) => {
      const isImage = file.type ? file.type.startsWith("image/") : IMAGE_EXT.test(file.name);
      const key = `u${++seq}`;
      const preview = isImage ? URL.createObjectURL(file) : "";
      if (preview) previews.current.set(key, preview);
      return {
        key,
        name: file.name || "image",
        file,
        preview,
        status: isImage ? "queued" : "error",
        progress: 0,
        error: isImage ? undefined : t("هاد الملف مش صورة", "This file is not an image"),
      };
    });
    setItems((list) => [...list, ...fresh]);
    void run(fresh.filter((f) => f.status === "queued"));
  }

  const pendingCount = items.filter((i) => i.status !== "error").length;

  return (
    <div className="space-y-3">
      {canUpload ? (
        <label
          className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center text-sm text-neutral-500 hover:border-primary focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            add(Array.from(e.dataTransfer.files));
          }}
        >
          <span className="text-2xl" aria-hidden>
            ⬆
          </span>
          <span>{t("اسحب الصور هون أو اكبس لاختيارها (أكثر من صورة مرة وحدة)", "Drop images here or tap to choose (several at once)")}</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              // Copy the list now; the input is cleared only when all uploads are done.
              add(Array.from(e.target.files ?? []));
            }}
          />
        </label>
      ) : (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          {t(
            "رفع الصور بيشتغل لما تحط مفاتيح Cloudinary بملف ‎.env. لهلأ بتقدر تحط رابط صورة.",
            "Uploads work once Cloudinary keys are in .env. Meanwhile paste an image URL.",
          )}
        </p>
      )}

      {items.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6" aria-label={t("الصور اللي عم تنرفع", "Uploads")}>
          {items.map((it) => (
            <li key={it.key} className={`relative overflow-hidden rounded-lg border bg-white ${it.status === "error" ? "border-red-300" : ""}`}>
              {it.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.preview} alt="" className={`aspect-[3/4] w-full object-cover ${it.status === "error" ? "opacity-40" : "opacity-70"}`} />
              ) : (
                <div className="aspect-[3/4] w-full bg-neutral-100" />
              )}
              <div className="absolute inset-x-0 bottom-0 space-y-1 bg-white/90 p-1.5 text-xs">
                {it.status === "error" ? (
                  <>
                    <p className="line-clamp-2 font-medium text-red-600" role="alert">
                      ⚠ {it.error}
                    </p>
                    <div className="flex gap-1">
                      {it.preview && (
                        <button
                          type="button"
                          className="flex-1 rounded border border-neutral-300 px-1 py-1"
                          onClick={() => {
                            patch(it.key, { status: "queued", error: undefined });
                            void run([{ ...it, status: "queued" }]);
                          }}
                        >
                          {t("إعادة", "Retry")}
                        </button>
                      )}
                      <button type="button" className="flex-1 rounded border border-neutral-300 px-1 py-1" onClick={() => drop([it.key])}>
                        {t("إزالة", "Remove")}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="truncate text-neutral-600">
                      {it.status === "queued"
                        ? t("بالدور…", "Waiting…")
                        : it.status === "saving"
                          ? t("جارٍ الحفظ…", "Saving…")
                          : `${t("جارٍ الرفع", "Uploading")} ${Math.round(it.progress * 100)}%`}
                    </p>
                    <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(it.progress * 100)} aria-label={it.name}>
                      <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(it.progress * 100)}%` }} />
                    </div>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p role="status" aria-live="polite" className={`min-h-5 text-sm font-medium ${notice ? (notice.ok ? "text-green-700" : "text-red-600") : "text-neutral-500"}`}>
        {pendingCount > 0
          ? t(`جارٍ رفع ${pendingCount === 1 ? "صورة" : `${pendingCount} صور`}…`, `Uploading ${pendingCount} image${pendingCount === 1 ? "" : "s"}…`)
          : notice
            ? `${notice.ok ? "✓" : "⚠"} ${notice.text}`
            : ""}
      </p>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const u = url.trim();
          if (!/^https?:\/\/\S+$/i.test(u)) {
            setUrlError(t("الرابط لازم يبلّش بـ https://", "The link must start with https://"));
            return;
          }
          setUrlError("");
          if (savingUrl) return;
          // Plain state (not a transition), so the 15 s timeout really re-enables the button.
          setSavingUrl(true);
          void (async () => {
            let res: Awaited<ReturnType<typeof addProductImages>>;
            try {
              res = await withTimeout(addProductImages({ productId, urls: [u] }));
            } catch {
              res = { ok: false, message: t("ما قدرنا نوصل للسيرفر", "Couldn't reach the server") };
            }
            setSavingUrl(false);
            if (res.ok) {
              setUrl("");
              setNotice({ ok: true, text: t("انضافت الصورة", "Image added") });
              router.refresh();
            } else setUrlError(res.message);
          })();
        }}
      >
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t("أو الصق رابط صورة", "Or paste an image URL")}
          aria-label={t("رابط صورة", "Image URL")}
          aria-invalid={urlError ? true : undefined}
          dir="ltr"
          inputMode="url"
          className="input"
        />
        <button type="submit" className="btn-secondary shrink-0" disabled={!url.trim() || savingUrl}>
          {savingUrl ? t("جارٍ…", "Adding…") : t("إضافة", "Add")}
        </button>
      </form>
      {urlError && (
        <p className="text-xs text-red-600" role="alert">
          {urlError}
        </p>
      )}
    </div>
  );
}
