# CLAUDE.md — working rules for this repo

## STABLE MODE (since 2026-11-30, tag `v1.0-stable`)
The store is live and approved. These rules come first:
- Unless the owner explicitly asks for a new feature or a redesign, change ONLY what the request names, with the smallest possible diff. No refactors, renames, cleanups, dependency upgrades, style tweaks or "while I'm here" improvements.
- If a fix needs changes elsewhere (other files, Base core, DB schema, migrations), STOP and ask first, explaining why.
- Database changes must be additive only (new tables/columns, nullable or with defaults). Never drop or rename a column or type in the same release that stops using it. Dropping happens in a later release, after the new code is live.
- Never run `npm run setup` / migrations on a live store DB before its new code is pushed and deployed, unless every change is additive.
- Never change the design, colors, fonts, layout, texts or prices unless asked.
- Never write test data to a real database; use a local DB for tests.
- Before committing: `npm run typecheck`, `npm run lint` and `npm run build` pass, and the affected page is checked at 360px in Arabic and English, light and dark.
- One fix = one commit, with a clear message. Don't push unless asked.
- At the end, list exactly which files changed and why, plus anything noticed but NOT changed.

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
