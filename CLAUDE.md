# CLAUDE.md — working rules for this repo

This is the **Base** template (clothing store + warehouse). Every store is a fork of it.

## Before you start
- Read **PROMPT.md** first — the full spec of this store template.
- If `src/custom/STORE.md` exists, read it. Store-specific changes go only in `src/custom/**`, `public/custom/**` and settings.
- Next.js 16 differs from older versions: check `node_modules/next/dist/docs/` before using an API (see also **AGENTS.md**). Middleware is `src/proxy.ts`.

## Rules
- Every UI string is bilingual: `t("عربي", "English")` via `tr(locale)` / `useT()`. Never ship one language only. Arabic is RTL.
- Stock changes ONLY through `moveStock()` in `src/lib/inventory.ts`, inside a DB transaction.
- Every admin server action / route handler starts with `requireUser(role)` (or `adminAction`); validate input with zod; recompute prices on the server.
- Nothing store-specific in code: it lives in the settings table (admin), `.env` — or `src/custom/` in store copies.
- Correlated SQL subqueries reference columns with `qcol(table)` (`import { q as qcol } from "@/db/qualify"`).
- After catalog/stock writes call `invalidate("catalog")`; after settings writes `invalidate("settings")`.
- Schema change → edit `src/db/schema.ts` → `npm run db:generate` → `npm run setup` → commit the SQL in `drizzle/`. Never edit an applied migration.
- Keep it fast and mobile-first (Server Components by default, minimal client JS).
- After changes run `npm run typecheck` and `npm run lint` and fix all errors. Done = those plus `npm run build` pass; test RTL + LTR and a 360px-wide phone.
- Explain changes to the owner in Arabic, briefly.

## Per-store customization (`src/custom/`)
- Store copies customize their look in `src/custom/` (`theme.css`, `home-extra.tsx`) and in admin → Settings → Look & colors.
- **Never edit src/custom in the template after creation.** The template ships those files once with empty defaults; stores own them (`.gitattributes`: `src/custom/** merge=ours`).
- New per-store hooks go in as NEW files in `src/custom/` with a safe default, imported from template code.
- Storefront slots (Header, Footer, HomePage, ProductCard, VariantPicker, …): `src/custom/<Slot>.tsx` is a thin wrapper; the Base look lives in `src/core/defaults/`, the props contracts in `src/core/custom-types.ts`. Core fetches all data and passes it as props (slots never query the DB); prices always come from `displayPrice()` (`src/lib/display-price.ts`). Improve defaults in `src/core/defaults/`, never in the wrappers.
