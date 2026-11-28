"use server";

import { requireUser } from "@/lib/auth";
import { cloudinaryConfigured, signUpload } from "@/lib/cloudinary";

/** Returns a short-lived signature so the browser can upload straight to Cloudinary. */
export async function getUploadSignature(folder: string) {
  await requireUser("staff");
  if (!cloudinaryConfigured()) return null;
  const safeFolder = folder.replace(/[^a-z0-9/_-]/gi, "").slice(0, 60) || "store";
  return signUpload(`store/${safeFolder}`);
}
