/**
 * Site URL helpers (pure, no server-only imports).
 * Admin fields like the favicon and the default share image accept a full URL
 * or a path on this site ("/custom/favicon.svg").
 */

/** NEXT_PUBLIC_SITE_URL without a trailing slash ("" when unset). */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
}

/** "" | "https://…" | "/path" (no protocol-relative "//…", no spaces). */
export function isUrlOrPath(v: string): boolean {
  return v === "" || /^https?:\/\/\S+$/i.test(v) || /^\/(?!\/)\S*$/.test(v);
}

/**
 * Full URL for metadata: full URLs unchanged, site paths prefixed with
 * NEXT_PUBLIC_SITE_URL (left relative when it isn't set), anything else → null.
 */
export function absoluteUrl(v: string | null | undefined): string | null {
  const u = (v ?? "").trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  if (/^\/(?!\/)/.test(u)) return `${siteUrl()}${u}`;
  return null;
}
