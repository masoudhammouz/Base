import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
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
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

export default withNextIntl(nextConfig);
