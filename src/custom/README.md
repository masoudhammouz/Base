# `src/custom/` — per-store customization

Every store is a copy (fork) of the **Base** template. To change how *your* store looks
without touching template files, edit **only this folder**. The template ships these
files once with empty defaults and **never changes them afterwards**, so
`git pull template main` can never overwrite your work here.

| File | What it's for |
|---|---|
| `theme.css` | Your own CSS, loaded after everything else (unlayered → it wins). Override `--store-*` variables, `.btn-primary`, `.input`, … |
| `home-extra.tsx` | `HomeExtra({ locale })` — extra section(s) rendered at the end of the home page. Returns `null` by default. |

Colors, font, corner style, home-page section order and the size assistant are
**settings**, not code: admin → Settings → *Look & colors*. Use this folder only for
what the settings can't do.

## One-time setup in each store copy
The repo's `.gitattributes` marks this folder `merge=ours`. Git only honours that after
you define the driver once per clone:

```bash
git config merge.ours.driver true
```

After that, `git pull template main` always keeps your store's own `src/custom/`.

## Rules
- Don't edit files outside `src/custom/` in a store copy unless you're ready to resolve merge conflicts on every template update.
- Keep UI text bilingual: `t("عربي", "English")`.
