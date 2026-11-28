"use client";

import { useRef, useState } from "react";
import { useT } from "@/lib/use-t";
import { img } from "@/lib/images";
import { getUploadSignature } from "@/app/[locale]/admin/(panel)/upload-actions";

/** Upload one file to Cloudinary (signed). Returns the secure URL. */
export async function uploadToCloudinary(file: File, folder: string): Promise<string> {
  const sig = await getUploadSignature(folder);
  if (!sig) throw new Error("Cloudinary is not configured (.env)");
  const body = new FormData();
  body.append("file", file);
  body.append("api_key", sig.apiKey);
  body.append("timestamp", String(sig.timestamp));
  body.append("signature", sig.signature);
  body.append("folder", sig.folder);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, { method: "POST", body });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error?.message ?? "Upload failed");
  return json.secure_url as string;
}

/** A form field holding an image URL: paste a link or upload a file. */
export function ImageInput({
  name,
  defaultValue,
  folder = "misc",
  canUpload,
  placeholder = "https://…",
}: {
  name: string;
  defaultValue?: string | null;
  folder?: string;
  canUpload: boolean;
  placeholder?: string;
}) {
  const t = useT();
  const [url, setUrl] = useState(defaultValue ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input type="text" name={name} value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" className="input" placeholder={placeholder} />
        {canUpload && (
          <>
            <button type="button" className="btn-secondary shrink-0" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? t("جارٍ الرفع…", "Uploading…") : t("رفع", "Upload")}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setBusy(true);
                setError("");
                try {
                  setUrl(await uploadToCloudinary(f, folder));
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setBusy(false);
                  e.target.value = "";
                }
              }}
            />
          </>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img(url, 240)} alt="" className="h-20 w-auto rounded-lg border object-contain" />
      )}
    </div>
  );
}
