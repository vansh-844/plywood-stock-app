-- Freight and another charge on a bill, the party's balance kept with the bill, and changes to a balance
-- without money passing through the shop. Only adds things, so the app that is running keeps working.

---------------------------------------------------------------- bills

alter table bills
  -- Added after GST, with no GST on them. Part of the total
  add column freight bigint not null default 0 check (freight >= 0),
  add column other_charge bigint not null default 0 check (other_charge >= 0),
  add column other_charge_for text not null default '',
  -- As it was when the bill was saved, so a bill prints the same later. Null: a walk-in, or from before this was kept
  add column balance_before bigint,
  add column last_paid bigint check (last_paid > 0),
  add column last_paid_on date,
  add constraint bills_last_paid_both_check check ((last_paid is null) = (last_paid_on is null));

-- The total now includes the charges
do $$
declare c text;
begin
  select conname into strict c from pg_constraint where conrelid = 'bills'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%total = %' and pg_get_constraintdef(oid) like '%round_off%';
  execute format('alter table bills drop constraint %I', c);
end $$;
alter table bills add constraint bills_total_parts_check check (total = taxable + cgst + sgst + igst + round_off + freight + other_charge);

---------------------------------------------------------------- no money through the shop

-- direct: a party paid a supplier for us. Both balances go down by the amount, which is above 0.
-- change: one balance is changed, for freight or a small difference. Above 0 raises it, below 0 lowers it.
create table adjustments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  request_id uuid not null,
  kind text not null check (kind in ('direct', 'change')),
  customer_id uuid,
  supplier_id uuid,
  amount bigint not null check (amount <> 0),
  day date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid not null,
  status text not null default 'ok' check (status in ('ok', 'cancelled')),
  cancelled_on date,
  cancelled_by uuid,
  cancel_reason text,
  unique (business_id, id),
  unique (business_id, request_id),
  constraint adjustments_who_check check (case kind when 'direct' then customer_id is not null and supplier_id is not null and amount > 0 else (customer_id is null) <> (supplier_id is null) end),
  check ((status = 'cancelled') = (cancelled_on is not null and cancel_reason is not null)),
  foreign key (business_id, customer_id) references customers (business_id, id),
  foreign key (business_id, supplier_id) references suppliers (business_id, id),
  foreign key (business_id, created_by) references users (business_id, id),
  foreign key (business_id, cancelled_by) references users (business_id, id)
);
create index on adjustments (business_id, day);
create index on adjustments (business_id, customer_id);
create index on adjustments (business_id, supplier_id);

alter table customer_entries add column adjustment_id uuid;
alter table customer_entries add constraint customer_entries_adjustment_fkey foreign key (business_id, adjustment_id) references adjustments (business_id, id);
alter table customer_entries drop constraint customer_entries_kind_check;
alter table customer_entries add constraint customer_entries_kind_check
  check (kind in ('opening', 'bill', 'bill_cancel', 'credit_note', 'payment_in', 'payment_out', 'payment_cancel', 'direct', 'change', 'adjustment_cancel'));
alter table supplier_entries add column adjustment_id uuid;
alter table supplier_entries add constraint supplier_entries_adjustment_fkey foreign key (business_id, adjustment_id) references adjustments (business_id, id);
alter table supplier_entries drop constraint supplier_entries_kind_check;
alter table supplier_entries add constraint supplier_entries_kind_check
  check (kind in ('opening', 'purchase', 'purchase_change', 'purchase_cancel', 'purchase_return', 'payment_out', 'payment_in', 'payment_cancel', 'direct', 'change', 'adjustment_cancel'));

---------------------------------------------------------------- rights

alter table adjustments enable row level security;
create policy own_business on adjustments to shop_app using (business_id = current_business()) with check (business_id = current_business());
revoke all on adjustments from public;
grant select, insert on adjustments to shop_app;
grant update (status, cancelled_on, cancelled_by, cancel_reason) on adjustments to shop_app;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then execute format('revoke all on adjustments from %I', r); end if;
  end loop;
end $$;
