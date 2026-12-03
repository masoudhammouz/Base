import { getSettings } from "@/lib/settings";
import { absoluteUrl } from "@/lib/site-url";
import { iconPng, iconSource } from "@/lib/share-meta";

/**
 * /favicon.ico built from the store logo (admin → Settings), so every store
 * gets its own icon without a file in the repo. Browsers and crawlers ask for
 * this path even without a <link>. Not behind src/proxy.ts (paths with a dot skip it).
 */
// Per request (not prerendered at build), so a new logo shows without a redeploy; browsers/CDN cache it a day.
export const dynamic = "force-dynamic";

const CACHE ="public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800";

/** An .ico file holding one 32×32 PNG (valid ICO since Windows Vista; every browser reads it). */
function pngToIco(png: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(22 + png.length);
  const v = new DataView(out.buffer);
  v.setUint16(2, 1, true); // type: icon
  v.setUint16(4, 1, true); // one image
  out[6] = 32; // width
  out[7] = 32; // height
  v.setUint16(10, 1, true); // color planes
  v.setUint16(12, 32, true); // bits per pixel
  v.setUint32(14, png.length, true);
  v.setUint32(18, 22, true); // data offset
  out.set(png, 22);
  return out;
}

export async function GET() {
  const s = await getSettings();
  const src = iconSource(s);
  if (src) {
    try {
      const res = await fetch(iconPng(src, 32));
      if (res.ok) {
        const png = new Uint8Array(await res.arrayBuffer());
        return new Response(pngToIco(png), { headers: { "Content-Type": "image/x-icon", "Cache-Control": CACHE } });
      }
    } catch {
      // Cloudinary unreachable: fall through to the plain favicon / 404.
    }
  }
  const own = absoluteUrl(s.faviconUrl);
  // (Never redirect to this very path: an admin favicon of "/favicon.ico" would loop.)
  if (own && /^https?:\/\//i.test(own) && new URL(own).pathname !== "/favicon.ico") return Response.redirect(own, 302);
  return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=3600" } });
}
