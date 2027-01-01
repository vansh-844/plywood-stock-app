# How the app is built

One Next.js app and one PostgreSQL database. The browser talks only to the app, never to the database or to Supabase.

```
page (server) ── read(ctx => …) ──────────────► queries.ts ─┐
screen (browser) ── call("saveBill", input) ─► /api/do ─► runAction ─► action.run(ctx, input) ─┴─► one transaction, one business
```

## Saving

`src/server/actions/index.ts` lists every action. `runAction` in `run.ts`:

1. refuses if the action is `owner: true` and the person is a worker,
2. checks the input with its zod schema,
3. opens a transaction for the person's business and runs it. An error undoes everything.

`throw new UserError("…")` for anything the person can fix. The text is shown as written. `lines: { 2: "…" }` marks line 3 in orange. `code` lets the screen open the right box. Any other error becomes "Something went wrong" and is logged.

**Repeat saves.** The screen makes a `requestId` when a form opens and keeps it until the save is confirmed. The action looks for that id first and returns the earlier result. So a lost answer, then a second press, gives one bill.

**One at a time.** `lockBusiness` locks the shop's row until the transaction ends. Bill numbers come from `counters` in the same transaction, so a failed save uses no number. Saves take a few milliseconds, so the wait is not felt. Different shops never wait for each other.

## Reading

Pages call `read()` from `auth.ts`, which sends people without a sign-in to `/sign-in`, and workers away from pages marked `{ owner: true }`. Nothing is cached between requests: an old balance or stock count is worse than a few milliseconds. That is why `cacheComponents` is off.

A page appears before its data. `loading.tsx` next to each page shows its skeleton while the menu link is followed, and a list inside a page has its own `<Suspense>`, keyed by what was asked for, because a change of day or search does not show `loading.tsx` again. The answer has begun by the time something turns out to be missing, so a bill that is not there says so on screen with status 200. Files and `/api` still answer 404.

A shop can have thousands of items. Stock sends the first 50, and `/api/stock` gives the rest while scrolling and searches all of them on the server. The screen says which shop it shows (`x-shop`), so a tab left open on another shop gets nothing. Parties and long histories are read whole and drawn 50 rows at a time. New bill and New purchase still get every item, because their search must answer at once while typing. Links in long lists have `prefetch={false}`, or each row on screen would be a request.

The menu asks `/api/pulse` every 20 seconds. When the number changes, the page reads again.

## Keeping businesses apart

`inBusiness(id, …)` sets `app.business_id` for the transaction. Every table's policy compares it with the row. With no setting, no row shows. The app signs in as `shop_app`, which owns nothing, cannot skip the policies and has only the rights listed at the end of `0001_init.sql`. For example it cannot delete a bill or change an amount. Before anyone is signed in, only the `auth_*` functions can look things up.

The setting is per transaction (`set_config(…, true)`), so it works through a transaction-mode pooler, where connections are shared.

## The super admin

Opens new shops, gives owners a new password, switches a shop off, and works inside any shop with the owner's rights. `/admin`, `src/server/admin.ts`, `db/migrations/0003_super_admin.sql`.

- **No right across shops.** Super admins and their sign-ins are in `admins` and `admin_sessions`, which `shop_app` cannot read or write. It can only call the `admin_*` functions. Each takes the hash of the super admin's cookie and stops if that sign-in is not real, so a mistake in a shop's page cannot reach another shop.
- **Inside a shop** the super admin is a row in that shop's `users` with role `admin`, named "Asha (super admin)". All the usual rules and policies apply, and only the open shop's rows show. Every bill, payment and change carries that name. The row has no password or PIN, and the app's login cannot make one. `isOwner(ctx)` is true for it, so check that and never `role === "owner"`.
- **One open shop per sign-in**, kept in `admin_sessions.open_shop`. An old tab can still show another shop, so each save sends the shop its page shows (`x-shop`), and the server refuses if another one is open. The menu's 20-second check starts such a tab again.
- **An address of its own**, if `SHOP_HOST` and `ADMIN_HOST` are set (`src/lib/hosts.ts`, `src/proxy.ts`). The shops' address has no `/admin` and refuses its saves. The super admin's address has the shop pages too, because their cookie is only known there. This is only about what is shown: anyone can send any host name, so the sign-in checks stay what protects the data.
- **Switched off** (`businesses.active`): sign-ins of that shop stop working at once and new ones are refused. Nothing is deleted, and the super admin can still open it.

## History and totals

| Kept total | History it always equals | Kept by |
|---|---|---|
| `stock_items.qty` | sum of `stock_movements.delta` | trigger |
| `customers.balance` | sum of `customer_entries.amount` | trigger |
| `suppliers.balance` | sum of `supplier_entries.amount` | trigger |

Changes without money are rows in `adjustments`, each with its entry in one or both accounts. `npm run books` checks these, the bill numbers and the bill totals for all shops. Tests run it after every group.

## Today's summary

`src/server/summary.ts` makes the lines of a day from payments, entries and direct payments each time it is asked. Nothing is saved but the ticks. Closing the day works the lines out again inside the same lock, so something saved a moment before cannot be closed over unseen. `src/server/drawer.ts` has the one rule for what cash should be there.

## Reports

The reports read the bills directly. There are no saved totals and no nightly job, so they are always right and nothing has to be kept in step. Measured on made-up data on 31 Dec 2026, one year of dates: about 0.05 s or less for each report with one shop and 3 months of bills, and 0.4 s for the slowest with 3 shops and 5 years. The page asks for the figures and the first chart. The others come from `/api/reports/[part]` when they are nearly in sight. If the first one goes over a second on the live database, keep daily totals per item, updated by each save, before thinking of a job at night.

## Signing in

Two cookies for a shop. `shop_device` (one year) says a phone belongs to a shop. `shop_session` (14 hours) says who is using it. Both hold random tokens, and the database keeps only their hashes.

- Owner: phone number and password, from anywhere. This also adds the device.
- Workers: name and PIN, only on an added device. A device is added with a one-time code from the owner, good for 15 minutes.
- Super admin: phone number and password, only at `/admin/sign-in`, from anywhere. A cookie of its own, `shop_admin` (14 hours). It adds no device, and it ends any other sign-in in that browser. The try is counted before the password is checked, so many tries at once do not get past the limit. The first one is made with `ops/cloud.sh admin`, never from a web page.
- Five wrong tries lock that person for 15 minutes.

This is small code of our own (`auth.ts`, `secrets.ts`), because ready-made login libraries are built around email and do not know a shared counter laptop with PINs. Passwords and PINs are hashed with scrypt.

`/api/do` accepts only JSON from our own pages (Sec-Fetch-Site or Origin), and cookies are SameSite=Lax, so other sites cannot act for a signed-in person.

## The bill being typed

It lives only in the page (`new-bill.tsx`). Leaving, reloading or closing the tab clears it on purpose, after asking when it has items (`src/ui/leave.ts`). To keep one, hold it: held bills are in the database. Payments being typed are different: they stay in the browser's localStorage, one set per shop and person. `src/lib/draft.ts` turns the boxes into amounts with the same `calcBill` the server uses. Parts that read localStorage load with `ssr: false` through a small `*-loader.tsx` file.

## Files

PDFs are drawn with pdfkit in `src/server/pdf.ts`, on request, from the saved bill. A saved bill keeps its own copy of the item name, price, tax rate and buyer, so an old bill prints the same after prices change. The shop's name and address are today's.
