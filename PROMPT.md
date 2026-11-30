# PROMPT — Base Clothing Store + Warehouse (full specification)

Use this file as the single source of truth for building, extending or re-creating the project.
Paste it into any AI coding tool together with the repository.

---

## 1. Role & goal

You are a senior full-stack engineer. Build a **production-ready online clothing store with a built-in
warehouse (inventory) system**, fully controlled from an admin panel, for a small Palestinian fashion
business that sells **online only** (traffic mostly from Instagram, paid ads, WhatsApp).

The project is a **reusable template**: every new store is a copy (Git fork) with its own database and
`.env`. Nothing store-specific may be hard-coded — it lives in DB settings or `.env`.

First store: **Base** (بيس).

## 2. Non-negotiable principles

1. **Responsive on every device** — mobile-first; tested at 360px, 768px, 1280px, 1920px, in Arabic (RTL) and English (LTR).
2. **Very fast** — < 2 s first load on 4G, Lighthouse mobile ≥ 90. Server Components by default, minimal client JS,
   optimized images (Cloudinary `f_auto,q_auto`, responsive widths, lazy loading), cached storefront pages revalidated on admin edits.
3. **Simple** — product → size → cart → checkout in 3 steps; no annoying popups; each admin screen does one job.
4. **Complete** — every feature normally expected on a clothing site (see §5), "later" items clearly marked.
5. **Safe** — every server action re-checks auth & role; zod validation on all input; stock can never go negative;
   prices always recomputed on the server; no secrets sent to the browser.

## 3. Tech stack (fixed)

| Layer | Choice |
|---|---|
| Language | TypeScript (strict) |
| Framework | Next.js 16 App Router, Server Components, Server Actions, `proxy.ts` (formerly middleware) |
| Database | PostgreSQL (Neon in production) |
| ORM / migrations | Drizzle ORM + drizzle-kit (SQL migrations committed in `drizzle/`) |
| i18n | next-intl, locales `ar` (default, RTL) and `en`, URLs `/ar/...`, `/en/...`. A URL without a locale always opens Arabic (no Accept-Language detection); only the language switch sets the `lang` cookie that sends it to English (`rememberLocaleChoice`, `src/proxy.ts`). Store pages set canonical + hreflang (x-default = ar) via `localeAlternates()` (`src/lib/seo.ts`) |
| Styling | Tailwind CSS v4, font IBM Plex Sans Arabic (self-hosted via @fontsource) |
| Auth | Own implementation: bcrypt + signed JWT (jose) in httpOnly cookies. Separate cookies for admins and customers |
| Images | Cloudinary (signed direct upload from browser; delivery with transformations) |
| Email | Resend HTTP API (optional; if no key, emails are skipped and logged) |
| Hosting | Vercel + Neon; domain bought at the end |

## 4. Business rules (decided)

- Currency: ₪ ILS (configurable). Payment: **cash on delivery only**.
- Delivery zones & prices (admin-editable): **West Bank 20 ₪, Jerusalem 30 ₪, 48 areas (الداخل) 70 ₪**. Optional free-shipping threshold per zone.
- Delivery company: **Busta (بوسطة)**. No public API found → manual flow now (print waybill, type tracking number);
  pluggable `ShippingProvider` adapter interface ready for an API later.
- **Stock is deducted the moment the customer places the order**; restored on cancel / refused delivery / exchange return.
  Overselling is impossible (row locks + `CHECK stock >= 0`).
- **Exchange policy**: customer must report within **1 day of delivery**; **no refunds**; customer pays the exchange delivery fee.
- Customer accounts are **optional**: guest checkout by phone, or account (orders, saved addresses, notifications, exchange requests).
- Order sources: website, Instagram, WhatsApp, other (admin creates manual orders so all sales go through stock & reports).
- Meta Pixel + Google Analytics IDs configurable in settings (paid ads are used).

## 5. Features

### 5.1 Storefront (customer)
- Announcement bar (admin text, both languages).
- Header: logo, category menu, search, account, cart count; mobile drawer menu.
- Home: banners (mobile + desktop image, link, schedule), category tiles, featured products, new arrivals.
- Category page: filters (size, color, price range, in-stock only), sort (newest, price ↑/↓, best selling), pagination.
- Product card: image (second image on hover), name, price, old price, badges (New, Sale %, Last pieces, Sold out).
- Product page: gallery that switches by color, zoom, optional video; color & size pickers (sold-out sizes crossed out),
  "only N left" when low; **size guide** (cm table per category) + **model info** ("model is 180 cm wearing L");
  **size assistant** (height + weight, or height only for kids charts; fit tight/regular/loose → best size, the alternative for the other fit, a "between two sizes" hint, only sizes the product has, stock for the chosen variant, out-of-range → ask on WhatsApp; the answer is pre-selected and the profile kept in localStorage; chart lookup product → category → parent; `src/lib/size-assistant.ts`, tests `npm test`; slot `SizeAssistant`; order items record `size_assistant_used` / `size_recommended`, report in admin → Reports);
  delivery price per zone + exchange policy under the add-to-cart button; **notify me when available** for sold-out sizes;
  share link with OG image; WhatsApp "ask about this product"; related products.
- Search with live suggestions (Arabic & English names, SKU).
- Cart (persisted in the browser), zone-based delivery fee, coupon code, free-shipping progress.
- Checkout (single page): name, phone, alt phone, delivery zone, and a **required address**: city / town (datalist of cities from past orders in that zone; free text allowed), neighbourhood / area, address details (street, building, landmark, ≥ 5 chars); delivery notes optional. Validated on the server with zod (`src/lib/address.ts`, the same rules for saved addresses and the admin manual / exchange order form), with an error next to each field. Account holders get saved addresses (pre-filled). Orders placed before `area` existed keep their whole address in "address details".
  Server re-validates stock & prices inside a transaction.
- Order confirmation (order number, summary, WhatsApp button) and order tracking (order number + phone, or from account).
- Customer account: register/login (phone or email + password), orders & statuses, addresses, in-site notifications
  (+ email when configured), request exchange within the allowed window.
- Static pages managed by admin: About, Exchange policy, Delivery, Contact.
- Floating WhatsApp button. SEO: metadata, OG images, sitemap.xml, robots.txt, hreflang.
- Later: wishlist, recently viewed, reviews with photos, "complete the look".

### 5.2 Admin
- Login, roles **owner > admin > staff** (staff: orders + inventory only, never sees cost/profit; only owner manages users).
- Dashboard: today's orders, pending orders, month sales, low-stock list, uncollected COD.
- Settings: identity, logo, favicon and default share image (og:image; full URL or a site path like `/custom/favicon.svg`,
  resolved against `NEXT_PUBLIC_SITE_URL`), colors, contacts, socials, currency, low-stock threshold, announcement bar,
  exchange days, Meta Pixel ID, GA ID, shipping provider.
- Categories (2 levels, image, order, active) + **size chart** per category (measurement columns × sizes, and height/weight
  ranges per size for the assistant).
- **Collections** `/admin/collections` (many-to-many, across categories: seasons, drops, campaigns): name, slug, description,
  optional image + accent color, order (↑/↓), active. Product form: collections picker; products list: filter by collection +
  bulk "add to / remove from collection". Store: `/collections/[slug]` (the normal listing), and collection chips on the shop
  and category pages (`?collection=slug`, label from settings, e.g. «الموسم») shown only when products in that listing have one.
  Inactive or empty collections are hidden, like categories. Cards and product pages get `collections` in their slot props.
  With no collections the store looks exactly as before.
- Attributes & values (Size, Color with hex, any new attribute).
- Sleeve (optional, `src/lib/sleeve.ts`): attribute code `sleeve`, first value = short sleeve (the default), others = long. Turned on per store with `scripts/sleeve-attribute.ts` (dry run; `--apply`). No sleeve value = short sleeve everywhere; the choice only shows on products that also have long sleeves (short preselected). Admin → product → «أضف نسخة كم طويل»: tags the variants short and creates the long twins (stock 0), idempotent; undo only while the long ones have no stock, orders or purchases. Listings get a «الكم» chip row (`?sleeve=short|long`) when a listed product has long sleeves; cards get `longSleeve` («كم طويل متوفر»).
- Products: bilingual name/description, category, price, compare-at price, cost, status (draft/active/archived),
  featured, model info, video URL; **variant matrix** generated from chosen sizes × colors (auto SKU, initial stock,
  optional price override); images (upload, order, link to color); duplicate product; search & filters.
- Inventory: all variants with stock (filters: low, out, category), manual adjustment with mandatory reason,
  movement history per variant, low-stock alerts, stock value (cost & retail).
- Suppliers + **purchase receipts** (supplier, date, items, qty, unit cost → stock in).
- Shipping zones CRUD.
- Orders: list (filters: status, date, zone, source; search number/phone), detail, status changes with history,
  internal notes, edit items before shipping (stock auto-adjusted), tracking number, mark COD collected,
  printable invoice/waybill, WhatsApp confirmation message link, **manual order** creation, **exchange order** linked to original.
- Customers: profile, orders, total spent, notes, **blocklist** (warn on new orders).
- Back-in-stock requests list (notify when restocked).
- Coupons: percent / fixed / free shipping, min order, expiry, usage limit.
- Sales (automatic discounts, `src/lib/sale-match.ts` + `sales.ts`): percent / fixed, start/end. Covers the whole store or any mix of categories (sub-categories included), collections and specific products — OR inside one filter, AND between filters — plus an optional sleeve (short / long, per variant; product-level prices = short), minus excluded products. Biggest discount wins (never stacked), computed at request time in JS and SQL (same rule as checkout). Admin shows a live «هذا التخفيض رح يشمل X منتج» and a scope summary («موسم 24/25 · نسخة لاعب»).
- Banners, static pages.
- Reports: sales by period & source, profit (owner/admin), best sellers by product/size/color, stock value; CSV export.
- Users: owner adds admins/staff, disables accounts, resets passwords.
- **Stocktake (الجرد)** `/admin/stocktake`: one open session at a time; product list (search name/SKU/attribute value, category, "not counted only");
  per-product counting screen with big −/+ buttons (batched, optimistic), tap the number to type the exact count, undo last change,
  "counted ✓" per product → next product; session summary (net change per variant, pieces added/removed, value at cost for admin+), CSV.
- Later: Excel import, barcode labels, activity log, dead-stock report, Busta API.

## 6. Data model (PostgreSQL, Drizzle)

Bilingual columns `xxxAr` / `xxxEn`; money `numeric(10,2)`; timestamps with time zone.

settings (single row) · users (admins) · customers (phone unique, optional email/password, blocked) ·
customer_addresses · customer_notifications · categories (parent, size_chart jsonb) · collections · product_collections · attributes · attribute_values ·
products · product_images · product_variants (sku, price override, stock, CHECK ≥ 0) · variant_attribute_values ·
suppliers · purchases · purchase_items · stock_movements (signed qty, stock_after, type, refs, stocktake_session_id, reverts_movement_id) ·
stocktake_sessions · stocktake_product_checks · shipping_zones ·
coupons · orders (number sequence, source, status, totals, coupon, shipment fields, exchange_of_order_id) ·
order_items (snapshots) · order_status_history · banners · pages · back_in_stock_requests.

## 7. Conventions

- `src/app/[locale]/(store)/…` storefront, `src/app/[locale]/admin/…` admin, `src/lib/*` domain logic, `src/db/*` schema.
- All stock changes go through **one function** (`lib/inventory.ts → moveStock`) inside a DB transaction.
- UI strings are always bilingual: `t("عربي", "English")` via `tr(locale)` / `useT()` (older screens use `messages/*.json`). Never ship a string in one language only.
- Per-store look: settings (font, radius, light/dark default + header toggle, home sections, size assistant — `src/lib/theme.ts`; home content — admin → Home page, `src/lib/home-content.ts`; category accent color) + the `src/custom/` folder (slots: fonts, theme.css, Header, AnnouncementBar, Footer, HomePage, ProductCard, CategoryHeader, ProductHeroExtras, VariantPicker, AddToCartFeedback, EmptyCart, NotFound, Loader, ThemeToggle, SizeAssistant, home-extra, options) and `public/custom/`, which the template never edits after creation (`.gitattributes` merge=ours). Slot props: `src/core/custom-types.ts`; Base defaults: `src/core/defaults/`.
- Light/dark (storefront only): `<html data-theme="light|dark">` from the `theme` cookie (read only while the toggle is on) or the store default; "system" resolves `prefers-color-scheme` in an inline `<head>` script before first paint. `src/proxy.ts` marks admin requests (`x-store-area`) so the admin never gets a theme. Stores define both palettes in `theme.css` under `[data-theme="light"]` / `[data-theme="dark"]`; `dark:` utilities follow the attribute. Base default: light, toggle off.
- Store options: `src/custom/options.ts` declares on/off settings (checkboxes in Look & colors, saved in `settings.customOptions`); read them with `customOption(settings, key)` from `src/lib/custom-options.ts`.
- The default home page always renders exactly one `h1` (hero title, else the welcome block, else a visually hidden store name).
- `npm run setup` = migrate + seed (settings, Size/Color, zones, owner). Safe to re-run.
- Commit migrations; never edit an applied migration.

## 8. Definition of done

Typecheck, lint and `next build` pass; browser test of: admin login → create category/size chart → product with
variants → storefront browse/filter → size assistant → cart → checkout → stock decreased → admin changes status →
cancel restores stock → customer account sees order; both languages; mobile width.
