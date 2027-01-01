-- Today's summary: expenses, salaries, advances, money the family takes, cash at home and at the bank, a tick for
-- each entry that was checked, cheques on their way to the bank, and bills paid straight to our supplier.
-- Only adds things, so the app that is running keeps working.

---------------------------------------------------------------- people the shop pays

-- Also those who never sign in. Workers who do are here too, with the same name.
create table staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  name text not null check (name <> ''),
  user_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, user_id),
  foreign key (business_id, user_id) references users (business_id, id)
);
insert into staff (business_id, name, user_id, active) select business_id, name, id, active from users where role = 'worker';

---------------------------------------------------------------- money in and out that is not a party's or a supplier's

-- What went out of the drawer or the bank, or came back. An advance that a salary cuts is not money again:
-- amount is what was paid, and amount + cut is the whole salary.
-- home: cash taken home or brought back, still the shop's. bank: cash put in the bank or taken from it.
-- For both, direction is how it goes for the drawer.
create table cash_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  request_id uuid not null,
  kind text not null check (kind in ('expense', 'salary', 'advance', 'family', 'home', 'bank')),
  what text not null default '',                  -- the kind of expense, or who in the family took it
  staff_id uuid,
  direction text not null default 'out' check (direction in ('in', 'out')),
  amount bigint not null check (amount >= 0),
  cut bigint not null default 0 check (cut >= 0),
  method text not null check (method in ('cash', 'upi', 'bank')),
  day date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid not null,
  status text not null default 'ok' check (status in ('ok', 'cancelled')),
  cancelled_on date,
  cancelled_by uuid,
  unique (business_id, id),
  unique (business_id, request_id),
  check ((kind in ('salary', 'advance')) = (staff_id is not null)),
  check (kind not in ('expense', 'family') or what <> ''),
  check (direction = 'out' or kind in ('home', 'bank')),
  check (method = 'cash' or kind not in ('home', 'bank')),
  check (cut = 0 or kind = 'salary'),
  check (amount > 0 or cut > 0),
  check ((status = 'cancelled') = (cancelled_on is not null and cancelled_by is not null)),
  foreign key (business_id, staff_id) references staff (business_id, id),
  foreign key (business_id, created_by) references users (business_id, id),
  foreign key (business_id, cancelled_by) references users (business_id, id)
);
create index on cash_entries (business_id, day);
create index on cash_entries (business_id, cancelled_on) where cancelled_on is not null;
create index on cash_entries (business_id, staff_id) where staff_id is not null;

---------------------------------------------------------------- ticks

-- One row for each thing that was ticked on a page of Today's summary. `day` is the page it was ticked on.
-- `subject` is made and checked by src/server/summary.ts, never taken from the screen as it is.
create table day_checks (
  business_id uuid not null references businesses,
  tab text not null check (tab in ('cash', 'upi', 'bank')),
  subject text not null,
  day date not null,
  checked boolean not null default true,
  checked_by uuid not null,
  checked_at timestamptz not null default now(),
  primary key (business_id, tab, subject),
  foreign key (business_id, checked_by) references users (business_id, id)
);

-- How many entries were on the lists when the day was closed, and how many were left for the next day.
-- Null: closed before there was a summary to check.
alter table day_closings
  add column entries int check (entries >= 0),
  add column unchecked int check (unchecked >= 0),
  add constraint day_closings_both_counts_check check ((entries is null) = (unchecked is null) and unchecked <= entries);

---------------------------------------------------------------- cheques

-- The day a cheque went to the bank. Null: it is still with us. One that bounced is a cancelled payment.
alter table payments
  add column banked_on date,
  add constraint payments_banked_check check (banked_on is null or (method = 'cheque' and direction = 'in'));

---------------------------------------------------------------- a bill paid to our supplier

-- The part of a bill the customer paid straight to a supplier. It is in bills.paid, next to the payments taken with the bill.
alter table adjustments
  add column bill_id uuid,
  add constraint adjustments_bill_fkey foreign key (business_id, bill_id) references bills (business_id, id);
alter table adjustments drop constraint adjustments_who_check;
alter table adjustments add constraint adjustments_who_check check (case kind
  when 'direct' then (customer_id is not null or bill_id is not null) and supplier_id is not null and amount > 0
  else (customer_id is null) <> (supplier_id is null) and bill_id is null end);
create index on adjustments (bill_id) where bill_id is not null;

---------------------------------------------------------------- rights

do $$
declare t text; r text;
begin
  foreach t in array array['staff', 'cash_entries', 'day_checks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_business on %I to shop_app using (business_id = current_business()) with check (business_id = current_business())', t);
    execute format('revoke all on %I from public', t);
    execute format('grant select, insert on %I to shop_app', t);
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if exists (select 1 from pg_roles where rolname = r) then execute format('revoke all on %I from %I', t, r); end if;
    end loop;
  end loop;
end $$;
grant update (name, active) on staff to shop_app;
grant update (status, cancelled_on, cancelled_by) on cash_entries to shop_app;
grant update (day, checked, checked_by, checked_at) on day_checks to shop_app;
grant update (banked_on) on payments to shop_app;
