# Shop app: guide for anyone changing this code

A web app for a small plywood, hardware and doors shop in India: GST bills, stock, customer credit, payments. Used at the counter by an owner and a few workers, on phones and one laptop. It holds several shops, each with separate data. A super admin opens new shops at `/admin` and can work in every shop with the owner's rights. It must stay **simple to use and very practical**.

Read this file first. Then read what your task needs:

| Task | Read |
|---|---|
| Anything that saves data, or a new table | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Money, GST, credit, payment days, purchases, stock, returns, bill numbers | [docs/RULES.md](docs/RULES.md) |
| Step-by-step for common changes | [docs/HOW-TO.md](docs/HOW-TO.md) |
| Screens and wording | [docs/SCREENS.md](docs/SCREENS.md) |
| Going live, backups, restoring | [docs/DEPLOY.md](docs/DEPLOY.md) |
| What was built, and which choices are only defaults | [docs/PLAN.md](docs/PLAN.md) |

## Run it

Needs Node 22 and PostgreSQL 15 or newer on this computer (`docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:17` is enough).

```
cp .env.example .env
npm ci
createdb -h localhost -U postgres shop      # once
npm run db:migrate                          # tables, and the limited shop_app login
npm run db:seed                             # a made-up shop
npm run dev                                 # http://localhost:3000
```

Demo owner: phone 9000000001, password demo-1234, PIN 9999. Demo workers: Suresh 1234, Mohan 5678. Demo super admin, at `/admin`: phone 9000000000, password demo-admin-1234.

## Check it

| Command | What | Time |
|---|---|---|
| `npm run test:unit` | Money, GST, dates, search, sheets, the bill while typed | 1 s |
| `npm run test:db` | Every action against a real, throwaway database, including two people at once | 5 s |
| `npm run test:e2e` | The built app in Chrome, phone and laptop. Run `npm run build` first. `CHROME_PATH=/usr/bin/google-chrome` uses an installed Chrome | 1 min |
| `npm run test:backup` | Backup, restore, compare every row | 10 s |
| `npm run check` | Types, lint, all of the above except the backup | 3 min |

While working, run only what you touched: `npx vitest run tests/db/bills.test.ts -t "last sheets"`. Run `npm run check` before pushing. If you changed a rule on purpose, change its test and say so in the commit. Never weaken or skip a test to get it to pass.

## Rules that must not break

1. **Money is whole paise in a number.** No rupees with decimals in calculations, no floating point. Use `src/lib/money.ts` and `src/lib/bill-math.ts`.
2. **Every change goes through an action** in `src/server/actions/`, inside one transaction. Pages only read.
3. **An action that touches stock, balances or numbers calls `lockBusiness(ctx)` first.** This is what stops two people selling the same last sheet and keeps bill numbers without gaps. Removing it makes tests fail.
4. **History is only added to.** Never update or delete `stock_movements`, `customer_entries`, `change_log`, or a saved bill's amounts. To undo, add the opposite. The database refuses anything else.
5. **Never write `stock_items.qty` or `customers.balance`.** Triggers keep them equal to their history.
6. **Every table has `business_id`, a row-level security policy and foreign keys that include `business_id`.** The app connects as `shop_app`, which cannot see other businesses. The one exception is the super admin's functions in `0003_super_admin.sql`, and each of those checks the super admin's own sign-in first. Never read across shops in any other way.
7. **The server never trusts the screen.** Prices, limits, totals and stock are worked out again on the server.
8. **A save that may be repeated carries a `requestId`** made once by the screen, so a lost answer never saves twice.
9. **Cost is for the owner only.** Queries that return cost check `isOwner(ctx)` themselves.
10. **Migrations that have run are never edited.** Add a new file in `db/migrations`.
11. No secrets, real customer data or real shop data in the repository.

## Where things are

```
db/migrations/        SQL, run once each in order of name
src/lib/              Rules with no database, used by both screen and server
src/server/           Database, sign-in, queries for pages, PDFs, GST file
src/server/actions/   Every change the app can make, listed in index.ts
src/app/(shop)/       One folder per page. The page reads, a client part next to it does the typing
src/app/admin/        The super admin's pages: all shops, new shop, owners. src/server/admin.ts does the work
src/proxy.ts          Which address shows which pages, when the app has two. Rules in src/lib/hosts.ts
src/app/api/          do/[name] runs an action, files/ gives PDFs and Excel, pulse/ is the menu's number
src/ui/               Shared parts of screens
scripts/  ops/        Migrate, demo data, new shop, book check. Backup and restore
tests/                unit, db, e2e
```

## Before asking for a review

- The app was opened at phone width (390) and laptop width (1280), and the change was used by hand.
- New words on screen are plain, short English. See docs/SCREENS.md.
- The docs above still tell the truth.
- Nothing was deployed, and no paid service was opened, without the owner of this repository saying so.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
