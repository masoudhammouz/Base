/**
 * Image delivery helper. Cloudinary URLs get automatic format/quality and
 * the requested width; any other URL is returned unchanged.
 */
export function img(url: string | null | undefined, width = 800): string {
  if (!url) return "";
  if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
    return url.replace("/upload/", `/upload/f_auto,q_auto,c_limit,w_${width}/`);
  }
  return url;
}

/** srcset for responsive <img>. */
export function srcSet(url: string | null | undefined, widths = [320, 480, 640, 800, 1080, 1400]) {
  if (!url || !url.includes("res.cloudinary.com")) return undefined;
  return widths.map((w) => `${img(url, w)} ${w}w`).join(", ");
}
