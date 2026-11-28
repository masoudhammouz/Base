# CLAUDE.md — working rules for this repo

This is the **Base** template (clothing store + warehouse). Every store is a fork of it.
Full spec: **PROMPT.md**. Next.js 16 notes: **AGENTS.md** — read the guide in `node_modules/next/dist/docs/` before writing Next code.

## Rules
- Stock changes ONLY through `moveStock()` in `src/lib/inventory.ts`, inside a DB transaction.
- Every admin server action / route handler starts with `requireUser(role)` (or `adminAction`); validate input with zod.
- UI strings are bilingual: `t("عربي", "English")` via `tr(locale)` / `useT()`. Never ship one language only.
- After catalog/stock writes call `invalidate("catalog")`; after settings writes `invalidate("settings")`.
- Schema change → edit `src/db/schema.ts` → `npm run db:generate` → commit the SQL in `drizzle/`. Never edit an applied migration.
- Nothing store-specific is hard-coded: it lives in DB settings or `.env`.
- Done = `npm run typecheck`, `npm run lint`, `npm run build` pass; test RTL + LTR and a 360px-wide phone.

## Per-store customization (`src/custom/`)
- Store copies customize their look in `src/custom/` (`theme.css`, `home-extra.tsx`) and in admin → Settings → Look & colors.
- **Never edit src/custom in the template after creation.** The template ships those files once with empty defaults; stores own them (`.gitattributes`: `src/custom/** merge=ours`).
- New per-store hooks go in as NEW files in `src/custom/` with a safe default, imported from template code.
