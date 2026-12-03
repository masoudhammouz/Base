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

/**
 * Product photos: always delivered cropped to 3:4 (smart crop, g_auto) at the
 * requested width, so every product image has the same shape whatever was
 * uploaded. The original on Cloudinary is never changed. Other URLs are
 * returned unchanged (the CSS box crops them with object-cover).
 */
export function productImg(url: string | null | undefined, width = 600): string {
  if (!url) return "";
  if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
    return url.replace("/upload/", `/upload/c_fill,g_auto,ar_3:4,w_${width},f_auto,q_auto/`);
  }
  return url;
}

/** srcset of 3:4 product crops (see productImg). */
export function productSrcSet(url: string | null | undefined, widths = [300, 400, 500, 600]) {
  if (!url || !url.includes("res.cloudinary.com")) return undefined;
  return widths.map((w) => `${productImg(url, w)} ${w}w`).join(", ");
}
