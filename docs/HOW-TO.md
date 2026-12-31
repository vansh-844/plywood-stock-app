# How to make common changes

## Change something that is saved

1. Find the action in `src/server/actions/`. Change its zod `input` and its `run`.
2. If it writes stock, balances or numbers, `await lockBusiness(ctx)` comes first.
3. Call `log(ctx, …)` with one plain sentence, so it shows under Who changed what.
4. Add a test next to similar ones in `tests/db/`. `tests/db/shop.ts` opens a small shop: `s.owner("action", {…})`, `s.worker(…)`, `s.stock(id)`, `s.owes(id)`.
5. Change the screen. `call()` is typed from the action, so `npm run typecheck` finds every place.

## Add an action

Write it with `action({ input, owner?, run })`, then add it to `src/server/actions/index.ts`. That is all: it can now be called with `call("name", …)`.

## Add something the super admin does across shops

Write a function in a new migration, like those in `0003_super_admin.sql`: `security definer`, the token first, `admin_by_token(p_token)` before anything else, `admin_note` for the shop's history, then `revoke all … from public` (and Supabase's roles) and `grant execute … to shop_app`. Call it from `adminActions` in `src/server/admin.ts`. Add it to the list of refused calls in `tests/db/admin.test.ts`. What an owner can do too needs nothing new: the super admin opens the shop and does it there.

## Add a column or table

Add `db/migrations/0007_what.sql` (the next number). Never edit one that has run. A new table needs all of this, or the app will not see its rows:

```sql
create table things (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  customer_id uuid,
  unique (business_id, id),
  foreign key (business_id, customer_id) references customers (business_id, id)
);
create index on things (business_id);
alter table things enable row level security;
create policy own_business on things to shop_app using (business_id = current_business()) with check (business_id = current_business());
grant select, insert on things to shop_app;   -- update only the columns that may change, delete almost never
```

A new column on an old table may need `grant update (column)`. Then `npm run db:migrate`. Tests use a new database each time. `tests/db/safety.test.ts` checks that every table is closed to other businesses.

Make changes in a way the running app survives, because the database changes a moment before the app does: add first, remove in a later release.

## Add a page

`src/app/(shop)/name/page.tsx` reads with `read()` and passes plain data to a client part. Owner pages use `read(…, { owner: true })`. Add it to `PLACES` in `src/ui/nav.tsx` only if it is one of the main places. Put a `loading.tsx` next to it with the page's real words and grey shapes for its data, from `src/ui/skeleton.tsx`. A test fails without one. Add its path to the last test in `tests/e2e/phone.spec.ts`, which checks width and accessibility.

## Change a tax rule or rate

Rates offered: `GST_RATES` in `src/lib/gst.ts`. The rate is stored on each item and copied to each bill line, so old bills never change. Look up the current rule on an official site before changing one, and note the source in the commit.

## Composition scheme instead of regular GST

A composition dealer gives a "bill of supply", charges no GST on it, and cannot sell to other states. It would need: a setting on `businesses`, tax of 0 in `prepare()` (`actions/bills.ts`) and in the screen's `workOut`, the title and note in `pdf.ts`, and a different report instead of `gst.ts`. Ask the accountant first.

## Prices that include tax

Keep storing prices before tax. Convert while typing, on the screen, and show both.

## Keep leftover cut pieces

Stock is already kept per size (`stock_items`), so a leftover is one more size with a count of 1. It would need: a flag on `stock_items` so leftovers are listed apart, a question after a cut ("What is left?") that adds a `stock_movements` row of a new kind, and hiding a leftover when its count is 0. Ask the shop how they measure and price leftovers first.

## Add a language

Text is written in the pages. The font already has Hindi letters. Start with the New bill and Payments pages and move their text into one file per language.

## Things that surprise people

- `next dev` rewrites the marked blocks at the end of AGENTS.md. Leave them.
- This Next.js is newer than most training data: `proxy.ts` instead of `middleware.ts`, and `params`, `searchParams` and `cookies()` are promises. The docs are in `node_modules/next/dist/docs/`.
- Scripts run with `--conditions=react-server`, so they can import files marked `server-only`.
- After changing `target` in tsconfig, delete `tsconfig.tsbuildinfo`.
- Dates are text, `YYYY-MM-DD`, in India time (`src/lib/dates.ts`). The server may run in any time zone.
- Money from the database is a number of paise, and counts are numbers with up to 3 decimals. `db.ts` sets this up.
