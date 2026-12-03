# Discord bot for the store — setup guide

## ملخص بالعربي

- **الجزء 1:** كل طلب جديد بيوصل على قناة بالديسكورد (الزبون، الجوال، العنوان، الأصناف، المجموع مع التوصيل، ورابط الأدمن) مع أزرار: ✅ تأكيد، ❌ إلغاء (بيسأل أول)، وقائمة «حالة أخرى». الأوامر: `/order` و`/orders` و`/confirm`. كل تغيير بينكتب بسجل الطلب «Discord: اسمك». كمان بيوصلك تنبيه من بوسطة لما الطلب ينسلّم أو يرجع أو يفشل التوصيل.
- **الجزء 2:** الأمر `/import` مع ملف المورّد (‎.xlsx أو ‎.csv). البوت بيقرأ الملف (Claude)، بيسألك عن أي شي مش واضح بأزرار، بيعرضلك معاينة (جديد / زيادة كمية) مع ملف، وما بيضيف إشي إلا لما تضغط ✅. المنتجات الجديدة بتنضاف **مخفية** لحد ما تحط صور. في زر ↩️ تراجع إذا ما انباع إشي.
- **قبل ما تنشر الكود:** طبّق ملفّي الترحيل `0017` و`0018` (بس بيضيفوا جداول جديدة، ما بيغيروا إشي موجود).
- بدون متغيرات Discord بالبيئة، كل هالإشي بيكون مطفي والمتجر بيشتغل عادي.

---

## What you get

**Part 1 — orders**
- Every new order is posted to your Discord channel with: order number, customer name, phone, address, items (size and quantity), total including delivery, and a link to the order in admin.
- Buttons on the message: **✅ Confirm**, **❌ Cancel** (asks "are you sure?" first), and an **"Other status…"** menu. After a click the message updates with the new status, who changed it, and any Bosta warning (for example "no Bosta area linked to this city").
- Messages also arrive when Bosta reports **delivered**, **returned** or a **failed delivery**.
- Slash commands (only you see the answers):
  - `/order number:100245` — show one order with its buttons
  - `/orders` — list new (pending) orders, with a menu to open one
  - `/confirm numbers:100245 100246 100247` — confirm several orders (max 10 per command), one result line per order
- Every change from Discord is saved in the order history as **"— Discord: your name"**.

**Part 2 — supplier files**
- `/import file:<your file> note:<optional>` reads a supplier order file (.xlsx or .csv, max 5 MB).
- The bot asks you about anything unclear (unknown column, missing version/season/price, a size you don't have, a product that looks like one you already have), one question at a time with buttons, menus or a small text box.
- Then it shows a **preview** (products, total pieces, new vs restock, plus a CSV file you can open in Excel) with **✅ Confirm & add**, **✏️ Edit** and **❌ Cancel**.
- Nothing touches your products until you press **✅ Confirm & add**. Pressing it twice never adds twice.
- New products are created **hidden (draft)** until you add images; the bot sends you the admin link for each one.
- **↩️ Undo** takes the added pieces back out, as long as none of them has been sold.

---

## 1. Apply the database changes (do this FIRST)

Two new migration files. They only **add** new tables (nothing existing is changed or removed):

| File | What it adds |
|---|---|
| `drizzle/0017_discord_orders.sql` | table `order_history_sources` (marks history entries made from Discord) |
| `drizzle/0018_discord_import.sql` | type `import_batch_status`, tables `import_batches` and `import_product_keys` |

How (from your computer, with `.env` pointing to the live Neon database):

```bash
git pull            # get the new code (I did not push; push it yourself first)
npm install         # new packages: @anthropic-ai/sdk and xlsx (SheetJS)
npm run db:migrate  # applies only the migrations not applied yet (0017 and 0018)
```

(`npm run setup` also works: it runs the same migrations and never overwrites existing data.)

Check it worked — in Neon's SQL editor:

```sql
select hash, created_at from drizzle.__drizzle_migrations order by created_at desc limit 2;
select count(*) from import_batches;   -- 0, no error
```

Then deploy the code. (If the code is deployed before the migrations, the store and checkout keep working; only the Discord features fail until the tables exist.)

---

## 2. Create the Discord application

1. Open <https://discord.com/developers/applications> → **New Application** → give it a name (e.g. "Store") → Create.
2. **General Information** page:
   - **Application ID** → this is `DISCORD_APP_ID`
   - **Public Key** → this is `DISCORD_PUBLIC_KEY`
3. **Bot** page (left menu):
   - Click **Reset Token** → copy it → this is `DISCORD_BOT_TOKEN`. Treat it like a password: never share it or put it in the code.
   - Turn **Public Bot** OFF (so nobody else can add it to their server).
   - You do **not** need any "Privileged Gateway Intents".

## 3. Invite the bot to your server

Open this link in your browser (replace `APP_ID` with your Application ID):

```
https://discord.com/oauth2/authorize?client_id=APP_ID&scope=bot+applications.commands&permissions=117760
```

Pick your server → Authorize. (117760 = View Channels, Send Messages, Embed Links, Attach Files, Read Message History.)

Tip: make the orders channel **private** (only you and your staff), because messages contain customer names, phones and addresses.

## 4. Get your user ID, channel ID and server ID

1. In Discord: **User Settings → Advanced → Developer Mode: ON**.
2. Right-click your own name → **Copy User ID** → `DISCORD_ADMIN_USER_IDS`
   (several people: separate with commas, e.g. `1234,5678`). Only these people can use the buttons and commands.
3. Right-click the orders channel → **Copy Channel ID** → `DISCORD_ORDERS_CHANNEL_ID`
4. Right-click your server icon → **Copy Server ID** → `DISCORD_GUILD_ID` (optional but recommended: the bot then only accepts your server, and the commands show up instantly).

## 5. Get an Anthropic (Claude) API key (only for `/import`)

1. Open <https://console.anthropic.com> → sign in → **Settings → API Keys → Create Key** → copy it → `ANTHROPIC_API_KEY`.
2. Add some credit under **Billing** (each file read costs a few cents, depending on its size).

Without this key everything else works; `/import` just answers that it needs the key.

## 6. Add the environment variables on Vercel

Vercel → your project → **Settings → Environment Variables** → add each one for **Production** (all are server-only; never add `NEXT_PUBLIC_` in front):

| Name | Value |
|---|---|
| `DISCORD_APP_ID` | Application ID |
| `DISCORD_PUBLIC_KEY` | Public Key |
| `DISCORD_BOT_TOKEN` | Bot token |
| `DISCORD_ORDERS_CHANNEL_ID` | Channel ID |
| `DISCORD_ADMIN_USER_IDS` | your user ID(s), comma separated |
| `DISCORD_GUILD_ID` | Server ID (optional) |
| `ANTHROPIC_API_KEY` | Claude API key (optional, for `/import`) |

Make sure `NEXT_PUBLIC_SITE_URL` is set to your real address (e.g. `https://yourstore.com`): the admin links in Discord use it.

Then **Deployments → … → Redeploy** so the new variables are used.

## 7. Set the Interactions Endpoint URL

Back in the Developer Portal → **General Information** → **Interactions Endpoint URL**:

```
https://YOUR-DOMAIN/api/discord/interactions
```

Click **Save Changes**. Discord sends a test request; it is only accepted when the deploy from step 6 is live with the right `DISCORD_PUBLIC_KEY`. If it says it couldn't verify the URL, check the domain, the public key and that you redeployed.

## 8. Register the slash commands

On your computer, add these to `.env.local` (this file is not committed):

```
DISCORD_APP_ID=...
DISCORD_BOT_TOKEN=...
DISCORD_GUILD_ID=...
```

Then run:

```bash
npm run discord:register
```

It prints `✓ Registered for server …: /order, /orders, /confirm, /import`. It talks to Discord only, never to the database. Run it again if the commands ever change. (Without `DISCORD_GUILD_ID` the commands are global and can take up to an hour to appear.)

By default only server **administrators** see the commands. To let a staff member who isn't an admin use them: Server Settings → Integrations → your bot → allow them — and add their user ID to `DISCORD_ADMIN_USER_IDS`.

## 9. Choose what your store sells (for `/import`)

`src/custom/import-config.ts` decides the versions, seasons and suggested prices:

- **Football jerseys** (current setting): versions Player 120, Fan 100, Economy player 80, Kids 80 (ILS); seasons 24/25, 25/26, 26/27, World Cup 2026.
- **General clothing**: change the line to `export const importConfig: ImportConfig = GENERAL_CLOTHING_IMPORT;` (and import it) — no versions or seasons; the price comes from the file or the bot asks you.
- Or write your own (see `src/core/import-presets.ts`). Changing it needs a commit + deploy.

---

## Manual test checklist

Use a test order you can cancel afterwards (or a Neon test branch).

**Part 1**
- [ ] Endpoint URL saves in the Developer Portal (step 7).
- [ ] Place an order on the website → a message appears in the channel within a few seconds, with name, phone, address, items with sizes, total incl. delivery, and a working "Open in admin" button.
- [ ] Checkout still feels as fast as before.
- [ ] Press **✅ Confirm** → the message shows "Confirmed", your name and time; the order page in admin shows the change in History with "— Discord: <your name>". If Bosta is on: the order was sent to Bosta, or the message shows the Bosta warning.
- [ ] Press ✅ again on the old message → nothing changes twice (it says "already in that status").
- [ ] **❌ Cancel** → asks "Are you sure?" → **Back** returns; **Yes** cancels and the items go back to stock.
- [ ] **Other status…** → e.g. Processing → updates.
- [ ] `/order number:<a real number>` → shows the order with buttons; a wrong number → "Order not found".
- [ ] `/orders` → lists new orders; choosing one opens it.
- [ ] `/confirm numbers:<two pending numbers> 999999999` → one line per order (✅ / ⏭️ / ❓ not found).
- [ ] Ask someone NOT in `DISCORD_ADMIN_USER_IDS` to press a button → "Not allowed", nothing changes.
- [ ] Bosta: when the 30-minute sync sees "delivered" / returned / a failed delivery, a message arrives (once per Bosta status change).
- [ ] Remove `DISCORD_BOT_TOKEN` on a preview deploy → orders still work, nothing is posted (only a log line).

**Part 2**
- [ ] `/import` with a small supplier .xlsx → "Reading the file…" → questions (if any) → preview with the CSV attached.
- [ ] Open the CSV in Excel: Arabic shows correctly; NEW vs RESTOCK is right.
- [ ] Answer a question with each kind of control (menu, button, text box). Clicking a button on an older message says it was outdated.
- [ ] **✏️ Edit** → type e.g. "fan price 110" → the preview updates.
- [ ] **✅ Confirm & add** → "Added ✅" + a message with an admin link per new product. The new products are **hidden** (draft) in admin; stock movements show "Discord import #N".
- [ ] Double-click Confirm → still added only once.
- [ ] `/import` the same file again → everything shows as **restock** (no duplicates).
- [ ] **↩️ Undo** → asks first → pieces removed, new products archived. After selling one piece of an imported size, Undo refuses and says which product.
- [ ] A .pdf / a 6 MB file → refused with a clear message.
- [ ] **❌ Cancel** on a draft → "Import cancelled, nothing was added".

---

## Decisions I made while you were away

1. **No Arabic command names.** Discord doesn't support Arabic in `name_localizations` (its locale list has no "ar"; Discord would reject the commands). The Arabic is in the command and option descriptions instead.
2. **Command answers are private** (only you see `/order`, `/orders`, `/confirm`). New-order and Bosta messages, and `/import`, go to the channel so the team sees them and the Undo button stays there.
3. **Commands are hidden from non-admins** in the server by default, and on top of that only `DISCORD_ADMIN_USER_IDS` can do anything.
4. **"Source: Discord" is a new side table** (`order_history_sources`) instead of a new column on `order_status_history`, so no existing table changes and checkout can't break if the code is deployed before the migration. The admin order history shows "— Discord: name (@user, id)".
5. **The bulk-status logic moved** from `orders/bulk-actions.ts` to `src/lib/order-status-bulk.ts`, unchanged; the admin bulk action and Discord both call it. (A function exported from a "use server" file becomes a public endpoint, so the shared part had to live elsewhere.) A single Discord click uses the same function for one order, so it gets exactly the admin path: `changeOrderStatus()` then `autoSendToBosta()` for Confirmed, plus the same Bosta warning.
6. **Cancel and "Returned" both ask "are you sure?"** (both put stock back).
7. **`/confirm` takes max 10 orders** per command (Bosta can take up to 12 s per order); after ~200 s it stops and tells you which ones to run again.
8. **Requests older than 5 minutes are rejected** (protection against replaying a captured request), on top of the signature check.
9. **Bosta alerts** are sent only when Bosta's status text changes: delivered / returned (also by status wording, even before you map it in admin), or words like "failed", "rejected", "postponed", "no answer", "فشل", "رفض", "مؤجل", "مرتجع". The list is in `src/lib/discord/orders.ts`.
10. **`maxDuration = 300`** seconds on `/api/discord/interactions` (long work runs after the reply: Bosta sends, reading files with Claude). This works on Vercel with Fluid Compute (default for new projects, also on Hobby). If a deploy ever fails because of it, change it to `60` in `src/app/api/discord/interactions/route.ts` (big files may then time out).
11. **Model:** `claude-sonnet-5-5` ("latest Sonnet"), effort "medium", with Anthropic's server-side fallback turned on (if the model declines a request, Anthropic retries on another model automatically). The answer is forced into a fixed JSON shape and checked again with zod.
12. **SheetJS is installed from its official site** (`https://cdn.sheetjs.com/xlsx-0.20.3/…`), not from npm: the npm `xlsx` package is old and has known security issues. It reads values only: formulas are never calculated (the value saved in the file is used), macros are never read.
13. **File limits:** 5 MB, `.xlsx`/`.csv` only, downloaded only from `cdn.discordapp.com` / `media.discordapp.net`, max 5 sheets × 2000 rows, max 300 products per file. A file too big to read at once is refused with "split it" — never cut silently.
14. **Import settings are in `src/custom/import-config.ts`** with your jersey defaults active. ⚠️ This repo is the **Base** template: every store copy that pulls this update gets the jersey settings too. General-clothing stores should switch to `GENERAL_CLOTHING_IMPORT` (one line).
15. **Product names** are built as "name season – version" in both languages, e.g. "Real Madrid Home Jersey 25/26 – Player version" / "قميص ريال مدريد الأساسي 25/26 – نسخة اللاعب". Claude writes the Arabic name.
16. **Matching an existing product:** first a saved import key (name + version + season), then the exact product name. If a new product only *looks like* an existing one, the bot asks "same product or new?".
17. **New products:** status draft (hidden), no category, sale price from the file or the suggested price, cost price saved when the file has one. You add images and a category, then publish.
18. **Stock is added as "purchase" movements** (with the cost per piece when known) through `moveStock()`, but **no Purchases receipt** is created and no supplier is linked. Tell me if you want a purchase receipt per import.
19. **Unknown sizes:** you can map them to one of your sizes, add them as a new size (created when you confirm), or skip those pieces. "XXL" and "2XL" count as the same size.
20. **Products with colors** (variants with more than a size) are not restocked automatically; the preview marks them "add stock in admin".
21. **Back-in-stock emails** go out for restocked sizes that were sold out (same as a normal purchase).
22. **Undo** is refused if *any* sale happened on a touched size after the import (even of older stock) — the safe side. New products are archived (not deleted) so the stock history stays; new sizes stay. The batch then shows "Undone".
23. **Edit** = a free-text correction; Claude re-reads the file with it. Your answers about sizes stay; answers like "skip this product" or "same as product X" may be asked again.
24. **The preview file is CSV** (opens in Excel, Arabic OK). Cells that start like a formula (`=`, `+`, `-`, `@`) get a `'` in front so Excel never runs them.
25. **All bot texts are bilingual** "عربي · English" (Discord has no per-user Arabic setting).

## Things I'm not sure about / couldn't test

- **Not tested against real Discord or the real Claude API** (no keys here). Tested: signature checks (valid / tampered / old / bad), the not-allowed path, the confirm step and every import button/menu/text box against the local server, and the order-status and import logic (answers, stale clicks, double Confirm, re-import, Undo blocked after a sale, Undo) on a local test database — never the live one. The first real `/import` is the thing to watch.
- **Vercel duration limit** (decision 10) depends on your plan/settings.
- **Bosta status words** (decision 9): I don't know Bosta's exact status texts for failed deliveries; adjust the list after you see real ones.
- **Jersey defaults in the Base template** (decision 14): tell me if you'd rather Base ship the general preset and only the jersey store use the jersey one.
- `npm audit` shows a new **moderate** warning in `@stablelib/ed25519`, used by the Anthropic SDK's webhook helper (`standardwebhooks`). We don't use that helper (our Discord check uses Node's built-in crypto).
- The small history label on the admin order page wasn't checked visually at 360px (it's one short grey text like the existing "— user name").
