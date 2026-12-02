import "server-only";
import { createHash } from "node:crypto";

export function cloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET,
  );
}

/**
 * Image formats an upload may have. Signed, so the browser can't change it, and
 * Cloudinary rejects anything else (PDFs, archives…). svg/ico for logos and favicons.
 */
export const ALLOWED_FORMATS = "jpg,jpeg,png,webp,avif,gif,heic,heif,svg,ico";

/** Signature for a direct browser → Cloudinary signed upload. */
export function signUpload(folder: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  // Signed parameters in alphabetical order (Cloudinary's rule).
  const toSign = `allowed_formats=${ALLOWED_FORMATS}&folder=${folder}&timestamp=${timestamp}${process.env.CLOUDINARY_API_SECRET}`;
  const signature = createHash("sha1").update(toSign).digest("hex");
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME!,
    apiKey: process.env.CLOUDINARY_API_KEY!,
    timestamp,
    folder,
    allowedFormats: ALLOWED_FORMATS,
    signature,
  };
}
