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
ALLOW_SEED=1 npm run seed:demo   # (اختياري، قاعدة تجريبية بس) منتجات تجريبية + كوبون WELCOME10 — PowerShell: $env:ALLOW_SEED=1; npm run seed:demo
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
| `ALLOW_SEED=1 npm run seed:demo` | Demo catalog for testing (dev/test DB only; refuses without `ALLOW_SEED=1` on the command line, `.env` doesn't count) |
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

## Customizing a store copy
A store copy can completely restyle its storefront by editing **only** `src/custom/**`, `public/custom/**` and admin settings — so `git pull template main` never conflicts.

**Settings (no code):**
- **Settings → Look & colors:** colors, font (IBM Plex Sans Arabic / Cairo / Tajawal), corner style (sharp / rounded / pill), home-page sections order + on/off, size assistant on/off.
- **Home page:** announcement bar (several messages, on/off), hero (title, subtitle, image, two buttons), featured products (up to 11, in order; only published ones show), featured categories (in order), event countdown (Palestine time; hides itself when it's over). Empty = the default is shown.
- **Categories:** optional accent color and image per category.

**Code slots in `src/custom/`** — each file is a thin wrapper around the Base default in `src/core/defaults/`. Replace its body to restyle that piece. Props are typed in `src/core/custom-types.ts` (import them, don't redefine). Core fetches all data and passes it in — a slot never queries the database.

| Slot | What it is |
|---|---|
| `fonts.ts` | `next/font` definitions → class names on `<html>`, optional body font |
| `theme.css` | Your CSS. Unlayered, so it beats every template style and the settings colors (`:root { --store-primary: … }` works) |
| `Header.tsx` · `AnnouncementBar.tsx` · `Footer.tsx` | Layout pieces. Keep `data-cart-icon` on your cart link |
| `HomePage.tsx` | The whole home body: gets sections order, hero, countdown, banners, categories, product lists and `extra` (`home-extra.tsx`) |
| `ProductCard.tsx` | Card in every grid. Gets `pricing` (price, base, sale, badge, compare-at — the same helper as checkout), stock flags, category + parent slug, in-stock attribute values |
| `CategoryHeader.tsx` | Title area of a category page (name, description, image, accent, parent) |
| `ProductHeroExtras.tsx` | Extra area under the variant pickers; gets the product, all variants and the live selection. Renders nothing by default |
| `VariantPicker.tsx` | Renders the pickers and calls `onSelect`; selection/validation stay in core |
| `AddToCartFeedback.tsx` | After a successful add: gets the item, the source rect and the cart icon element (for a fly-to-cart animation) |
| `EmptyCart.tsx` · `NotFound.tsx` · `Loader.tsx` | Empty cart, 404, loading placeholder |
| `home-extra.tsx` | Extra content at the end of the default home |
| `STORE.md` | Notes about this store for people and AI tools (Base: "Base: the default store") |

**Store assets** (logo, favicon, static images) go in `public/custom/` → served at `/custom/…`.

**One-time setup in each store copy** (not in Base itself) — add to the copy's `.gitattributes`:
```
src/custom/** merge=ours
public/custom/** merge=ours
```
and run `git config merge.ours.driver true` once per clone. Then `git pull template main` keeps the store's own files whenever both sides changed them. New slot files the template adds later arrive with the Base default.

## Later (not built yet)
Wishlist · recently viewed · reviews · “complete the look” · Excel import · barcode labels · activity log · Busta API (adapter interface ready in `src/lib/shipping`).
