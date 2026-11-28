"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/use-t";
import { uploadToCloudinary } from "@/components/admin/image-input";
import { addProductImages } from "./actions";

export function ImagesUploader({ productId, canUpload }: { productId: number; canUpload: boolean }) {
  const t = useT();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [pending, start] = useTransition();

  const save = (urls: string[]) =>
    start(async () => {
      await addProductImages(productId, urls);
      router.refresh();
    });

  return (
    <div className="space-y-3">
      {canUpload ? (
        <div
          className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center text-sm text-neutral-500 hover:border-primary"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handle(Array.from(e.dataTransfer.files));
          }}
        >
          <span className="text-2xl">⬆</span>
          {progress || t("اسحب الصور هون أو اكبس لاختيارها (أكثر من صورة مرة وحدة)", "Drop images here or click to choose (multiple allowed)")}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void handle(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>
      ) : (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          {t(
            "رفع الصور بيشتغل لما تحط مفاتيح Cloudinary بملف ‎.env. لهلأ بتقدر تحط رابط صورة.",
            "Uploads work once Cloudinary keys are in .env. Meanwhile paste an image URL.",
          )}
        </p>
      )}
      <div className="flex gap-2">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("أو الصق رابط صورة", "Or paste an image URL")} dir="ltr" className="input" />
        <button
          type="button"
          className="btn-secondary shrink-0"
          disabled={!url || pending}
          onClick={() => {
            save([url]);
            setUrl("");
          }}
        >
          {t("إضافة", "Add")}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );

  async function handle(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setError("");
    const urls: string[] = [];
    for (const [i, f] of images.entries()) {
      setProgress(`${t("جارٍ رفع", "Uploading")} ${i + 1}/${images.length}…`);
      try {
        urls.push(await uploadToCloudinary(f, `products/${productId}`));
      } catch (e) {
        setError((e as Error).message);
      }
    }
    setProgress("");
    if (urls.length) save(urls);
  }
}
