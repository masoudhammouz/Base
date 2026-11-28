# Clothing Store + Warehouse (template)

متجر أواعي + مخزن، عربي وإنجليزي، والأدمن بيتحكم بكل شي.
هذا **قالب**: لكل متجر جديد بتعمل نسخة منه بداتابيس خاصة فيها.

## Stack
- **Next.js 16** (App Router, Server Actions) + **TypeScript**
- **PostgreSQL** + **Drizzle ORM** (migrations in `drizzle/`)
- **next-intl** for Arabic (RTL) / English, URLs: `/ar/...`, `/en/...`
- **Tailwind CSS v4**, font: IBM Plex Sans Arabic
- Admin auth: bcrypt + signed JWT cookie (`jose`)

## تشغيل أول مرة / First run

```bash
npm install
cp .env.example .env        # عدّل القيم (الداتابيس، AUTH_SECRET، حساب الأدمن)
npm run setup               # جداول + إعدادات + مقاسات وألوان + حساب المالك
npm run dev                 # http://localhost:3000/ar/admin
```

بعد `npm run setup` امسح `SETUP_ADMIN_PASSWORD` من `.env`.

## متجر جديد من نفس القالب

1. على GitHub: اعمل **fork** (أو repo جديد من القالب كـ template).
2. أنشئ داتابيس PostgreSQL جديدة.
3. `cp .env.example .env` وغيّر `DATABASE_URL` و`AUTH_SECRET` و`NEXT_PUBLIC_SITE_URL` واسم المتجر.
4. `npm install && npm run setup`.
5. من لوحة الأدمن → الإعدادات: الاسم، اللوجو، الألوان، التواصل.

لسحب تحديثات القالب لمتجر موجود:
```bash
git remote add template <template-repo-url>   # مرة وحدة
git pull template main
npm run setup                                   # بيطبّق أي migrations جديدة
```

> قاعدة ذهبية: أي شي خاص بمتجر معيّن **ممنوع** ينكتب بالكود — بيروح على الإعدادات أو `.env`.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run setup` | Migrate + seed defaults + owner account (safe to re-run) |
| `npm run db:generate` | Create a migration after editing `src/db/schema.ts` |
| `npm run db:studio` | Browse the database in the browser |
| `npm run typecheck` / `npm run lint` | Checks |

## Structure
```
src/
  app/[locale]/            storefront (ar/en)
  app/[locale]/admin/      admin panel (login, dashboard, settings…)
  db/schema.ts             all tables (bilingual columns, variants, stock, orders)
  i18n/                    locales & routing
  lib/auth.ts              sessions, roles: owner > admin > staff
  lib/settings.ts          store settings (one row, editable from admin)
  lib/shipping/            delivery-company adapters
  proxy.ts                 locale routing + admin route guard
messages/ar.json, en.json  UI texts
drizzle/                   SQL migrations
scripts/setup.ts           first-run setup
```

## Data model highlights
- Stock lives on **product_variants** (size × color), not on products.
- Every stock change is a row in **stock_movements** (purchase, sale, return, cancel, adjustment) with `stock_after`, so quantities are always explainable.
- Orders snapshot product names/prices so old orders never change.
- `shipping_zones` hold delivery price per area + the delivery company's own area code.

## Delivery company integration
Implement `ShippingProvider` (`src/lib/shipping/types.ts`) in a new file, register it in `src/lib/shipping/index.ts`, then choose it in the admin. Default is `manual`.

## Roadmap
- [x] 1. Foundation: project, schema, ar/en + RTL, admin login, store settings
- [ ] 2. Catalog: categories, attributes, products, variants, image upload
- [ ] 3. Warehouse: stock in/out, suppliers, low-stock alerts, movement history
- [ ] 4. Storefront: home, category, product page, search & filters
- [ ] 5. Cart & checkout: COD, shipping zones
- [ ] 6. Orders: statuses, auto stock deduction/restore, delivery company API
- [ ] 7. Marketing: coupons, banners, pages
- [ ] 8. Reports: sales, profit, best sellers, stock value
