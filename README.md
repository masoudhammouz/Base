# Base — Clothing Store + Warehouse (template)

متجر أواعي + مخزن، عربي وإنجليزي، والأدمن بيتحكم بكل شي. المواصفات الكاملة بملف **PROMPT.md**.
هذا **قالب**: لكل متجر جديد بتعمل نسخة منه بداتابيس خاصة فيها.

## Stack
Next.js 16 (App Router, Server Actions) · TypeScript · PostgreSQL (Neon) + Drizzle ORM · next-intl (ar RTL / en) · Tailwind CSS v4 · Cloudinary (images) · Resend (optional email)

## تشغيل أول مرة / First run
```bash
npm install
cp .env.example .env        # DATABASE_URL, AUTH_SECRET, حساب الأدمن، (اختياري) Cloudinary
npm run setup               # جداول + إعدادات + مقاسات وألوان + مناطق التوصيل + صفحات + حساب المالك
npm run seed:demo           # (اختياري) منتجات تجريبية للتجربة + كوبون WELCOME10
npm run dev                 # المتجر: http://localhost:3000/ar  — الأدمن: /ar/admin
```
بعد التحديثات: `npm run setup` مرة ثانية بيطبّق أي migrations جديدة (آمن تعيده).

## What's inside
**Storefront:** home (banners, categories, new/featured/best sellers) · category & search with size/color/price/stock filters and sorting · product page (color gallery, sold-out sizes crossed, low-stock “only N left”, size guide, **size assistant** height/weight/fit, model info, delivery prices, exchange policy, notify-me, WhatsApp, share) · cart (saved in browser, re-priced from server) · one-page COD checkout with zones & coupons · order confirmation & tracking · optional customer accounts (orders, addresses, notifications, exchange requests) · static pages · sitemap, robots, OG, JSON-LD · Meta Pixel / GA.

**Admin:** dashboard · orders (filters, status flow with automatic stock restore, item editing before shipping, tracking number, COD collected, WhatsApp confirmation, printable invoice/waybill, manual orders from Instagram/WhatsApp, exchange orders) · customers (history, notes, blocklist) · products (bilingual, variant matrix, images per color, duplicate) · categories with size charts · sizes & colors · inventory (adjust with reason, movement history, stock value) · **stocktake** (phone-friendly +/− counting sessions, undo, summary) · purchases & suppliers · back-in-stock requests · coupons · banners · pages · reports (sales, profit, best sellers by product/size/color, source, zone, refusal rate) · CSV export · users & roles (owner/admin/staff) · settings.

## Rules that matter
- Stock changes ONLY through `moveStock()` in `src/lib/inventory.ts` (atomic, never below zero, logged).
- Stock is deducted when the customer orders; cancel/refused returns it.
- Every admin server action checks the role; prices are always recomputed on the server.
- UI strings are bilingual: `t("عربي", "English")`.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run setup` | Migrate + seed defaults + owner (safe to re-run) |
| `npm run seed:demo` | Demo catalog for testing |
| `npm run db:generate` | New migration after editing `src/db/schema.ts` |
| `npm run db:studio` | Browse the database |
| `npm run typecheck` / `lint` | Checks |

## New store from this template
Fork the repo → new Neon database → new `.env` → `npm install && npm run setup` → admin settings.

Once per store copy (so template updates never overwrite the store's own `src/custom/`):
```bash
git remote add template https://github.com/masoudhammouz/Base.git   # if not added yet
git config merge.ours.driver true
```
Pull template updates later with `git pull template main` then `npm run setup`.

## Customizing one store (without touching template files)
- **Settings → Look & colors:** colors, font (IBM Plex Sans Arabic / Cairo / Tajawal), corner style (sharp / rounded / pill), home-page sections order + on/off, size assistant on/off.
- **`src/custom/`** — the only folder a store edits: `theme.css` (own CSS, loaded last) and `home-extra.tsx` (extra content at the end of the home page). See `src/custom/README.md`.
  `.gitattributes` marks it `merge=ours`, so with the driver above `git pull template main` keeps the store's version.

## Later (not built yet)
Wishlist · recently viewed · reviews · “complete the look” · Excel import · barcode labels · activity log · Busta API (adapter interface ready in `src/lib/shipping`).
