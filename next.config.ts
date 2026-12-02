import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const isDev = process.env.NODE_ENV === "development";

/**
 * Content-Security-Policy (no nonces: Next's inline scripts need 'unsafe-inline').
 * Allows what the store loads from elsewhere:
 * - Meta Pixel: connect.facebook.net (script), www.facebook.com (tracking requests)
 * - Google Analytics: *.googletagmanager.com, *.google-analytics.com, *.analytics.google.com
 * - Cloudinary: api.cloudinary.com (admin uploads); images and product videos may be any
 *   https URL (admin logo / banner / image URL fields), so img-src and media-src allow https:
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://connect.facebook.net https://*.googletagmanager.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https://api.cloudinary.com https://www.facebook.com https://connect.facebook.net https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com${isDev ? " ws: wss:" : ""}`,
  "frame-src 'self' https://www.facebook.com https://*.googletagmanager.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  // Admin + store data changes constantly, so we render dynamically and
  // add caching deliberately per page later (instead of Cache Components).
  //
  // experimental.inlineCss was tried (2026-11-29, OFFSIDE store, Lighthouse
  // mobile, median of 3, category + product pages ar/en) and is NOT enabled:
  // render-blocking CSS went to 0 but perf stayed the same or dropped 1 point
  // (85–86 either way after the next/font change; 78–90 → 78–89 before it),
  // LCP was equal or slower, and every page got ~16 KiB heavier (the CSS is
  // sent inline AND in the RSC payload, and can't be cached across pages).
  // LCP here is bound by fonts/images, not CSS. Re-test before turning it on.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // No next/image in the store: Cloudinary resizes every image through its URL
  // (src/lib/images.ts: f_auto,q_auto,w_…). Vercel's /_next/image optimizer stays
  // off and accepts no outside URLs, so nobody can spend the store's quota with it.
  images: {
    unoptimized: true,
  },
};

export default withNextIntl(nextConfig);
