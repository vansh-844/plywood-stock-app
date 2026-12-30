-- Payment days, drivers and delivery, GST choices, retail or wholesale, purchase numbers and totals,
-- what the shop owes suppliers, and purchase returns. Only adds things, so the app that is running keeps working.

---------------------------------------------------------------- payment days

-- Days a party has to pay. New parties start with the shop's number, and each can have their own.
-- It shows who is late and never stops a bill. It takes the place of businesses.max_due_days (0002), which the app no longer reads.
alter table businesses add column default_payment_days int not null default 30 check (default_payment_days between 0 and 365);
-- Where a worker's request for an OK is sent. Empty: they choose the person in WhatsApp
alter table businesses add column approval_phone text not null default '' check (approval_phone ~ '^([0-9]{10})?$');
grant update (default_payment_days, approval_phone) on businesses to shop_app;
alter table customers add column payment_days int not null default 30 check (payment_days between 0 and 365);
grant update (payment_days) on customers to shop_app;
-- A shop that had already typed its days keeps them
update businesses set default_payment_days = least(max_due_days, 365) where max_due_days is not null;
update customers c set payment_days = b.default_payment_days from businesses b where b.id = c.business_id and b.default_payment_days <> 30;

---------------------------------------------------------------- drivers

create table drivers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  name text not null check (btrim(name) <> ''),
  phone text not null default '',
  created_at timestamptz not null default now(),
  unique (business_id, id)
);
-- One driver can have many
create table vehicles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  driver_id uuid not null,
  number text not null check (number ~ '^[A-Z0-9]{4,12}$'),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (driver_id, number),
  foreign key (business_id, driver_id) references drivers (business_id, id)
);

---------------------------------------------------------------- bills

alter table bills
  add column sale_type text check (sale_type in ('retail', 'wholesale')),   -- null: from before this was asked
  -- item: each item's own rate. percent: one rate for the bill. amount: typed in rupees. none: no GST
  add column gst_mode text not null default 'item' check (gst_mode in ('item', 'percent', 'amount', 'none')),
  add column delivery_date date,
  add column delivery_at text not null default '',
  add column driver_id uuid,
  -- Copied, so a bill keeps the driver it had
  add column driver_name text not null default '',
  add column driver_phone text not null default '',
  add column vehicle_number text not null default '',
  add constraint bills_driver_fkey foreign key (business_id, driver_id) references drivers (business_id, id),
  add constraint bills_no_gst_check check (gst_mode <> 'none' or cgst + sgst + igst = 0);
grant update (delivery_date, delivery_at, driver_id, driver_name, driver_phone, vehicle_number) on bills to shop_app;

-- So the page behind the owner's link can show whose bill it is
alter table approvals add column customer_id uuid, add column total bigint;
alter table approvals add constraint approvals_customer_fkey foreign key (business_id, customer_id) references customers (business_id, id);

---------------------------------------------------------------- purchases

alter table counters drop constraint counters_kind_check;
alter table counters add constraint counters_kind_check check (kind in ('bill', 'credit_note', 'receipt', 'voucher', 'purchase', 'purchase_return'));

alter table purchases
  add column number text check (length(number) <= 20),
  add column fy text,
  add column seq int,
  add column gst_mode text not null default 'none' check (gst_mode in ('percent', 'amount', 'none')),
  add column gst_bp int not null default 0 check (gst_bp between 0 and 10000),
  add column taxable bigint not null default 0 check (taxable >= 0),
  add column gst bigint not null default 0 check (gst >= 0),
  add column round_off bigint not null default 0,
  -- Owners only, like cost. Null: from before the shop kept what it owes suppliers
  add column total bigint check (total >= 0),
  add constraint purchases_number_key unique (business_id, number),
  add constraint purchases_seq_key unique (business_id, fy, seq),
  add constraint purchases_sum_check check (total is null or total = taxable + gst + round_off);
grant update (gst_mode, gst_bp, taxable, gst, round_off, total) on purchases to shop_app;

-- Goods that came in before get numbers in the order they came
with n as (
  select u.id, b.bill_prefix as prefix, f.fy, row_number() over (partition by u.business_id, f.fy order by u.received_on, u.created_at, u.id) as seq
    from purchases u join businesses b on b.id = u.business_id,
    lateral (select to_char(u.received_on - interval '3 months', 'YY') || '-' || to_char(u.received_on + interval '9 months', 'YY') as fy) f
)
update purchases u set fy = n.fy, seq = n.seq, number = 'P' || n.prefix || '/' || n.fy || '/' || n.seq from n where n.id = u.id;
insert into counters (business_id, kind, fy, next) select business_id, 'purchase', fy, max(seq) + 1 from purchases where seq is not null group by business_id, fy;

create table purchase_returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  request_id uuid not null,
  number text not null check (length(number) <= 20),
  fy text not null,
  seq int not null,
  return_date date not null,
  purchase_id uuid not null,
  supplier_id uuid not null,
  reason text not null default '',
  settle text not null check (settle in ('balance', 'refund')),
  taxable bigint not null check (taxable >= 0),
  gst bigint not null check (gst >= 0),
  round_off bigint not null,
  total bigint not null check (total >= 0),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  unique (business_id, id),
  unique (business_id, request_id),
  unique (business_id, number),
  unique (business_id, fy, seq),
  check (total = taxable + gst + round_off),
  foreign key (business_id, purchase_id) references purchases (business_id, id),
  foreign key (business_id, supplier_id) references suppliers (business_id, id),
  foreign key (business_id, created_by) references users (business_id, id)
);
create index on purchase_returns (business_id, return_date);
create index on purchase_returns (purchase_id);

create table purchase_return_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  purchase_return_id uuid not null,
  purchase_item_id uuid not null,
  qty numeric(12,3) not null check (qty > 0),
  taxable bigint not null check (taxable >= 0),
  gst bigint not null check (gst >= 0),
  unique (purchase_return_id, purchase_item_id),
  foreign key (business_id, purchase_return_id) references purchase_returns (business_id, id),
  foreign key (business_id, purchase_item_id) references purchase_items (business_id, id)
);
create index on purchase_return_items (purchase_item_id);

alter table stock_movements add column purchase_return_id uuid;
alter table stock_movements add constraint stock_movements_purchase_return_fkey foreign key (business_id, purchase_return_id) references purchase_returns (business_id, id);
alter table stock_movements drop constraint stock_movements_kind_check;
alter table stock_movements add constraint stock_movements_kind_check
  check (kind in ('opening', 'sale', 'sale_cancel', 'return', 'goods_in', 'goods_in_cancel', 'purchase_return', 'correction'));

-- A supplier gives money back only for a purchase return
alter table payments add column purchase_return_id uuid;
alter table payments add constraint payments_purchase_return_fkey foreign key (business_id, purchase_return_id) references purchase_returns (business_id, id);
do $$
declare c text;
begin
  select conname into strict c from pg_constraint where conrelid = 'payments'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%supplier_id IS NULL%' and pg_get_constraintdef(oid) like '%direction%';
  execute format('alter table payments drop constraint %I', c);
end $$;
alter table payments add constraint payments_supplier_check check (supplier_id is null or direction = 'out' or purchase_return_id is not null);

---------------------------------------------------------------- what the shop owes suppliers

alter table suppliers add column balance bigint not null default 0;   -- kept by trigger. Above 0: the shop owes them

create table supplier_entries (
  seq bigint generated always as identity primary key,
  business_id uuid not null references businesses,
  supplier_id uuid not null,
  entry_date date not null,
  kind text not null check (kind in ('opening', 'purchase', 'purchase_change', 'purchase_cancel', 'purchase_return', 'payment_out', 'payment_in', 'payment_cancel')),
  amount bigint not null check (amount <> 0),    -- above 0 raises what the shop owes
  purchase_id uuid,
  purchase_return_id uuid,
  payment_id uuid,
  user_id uuid not null,
  at timestamptz not null default now(),
  foreign key (business_id, supplier_id) references suppliers (business_id, id),
  foreign key (business_id, purchase_id) references purchases (business_id, id),
  foreign key (business_id, purchase_return_id) references purchase_returns (business_id, id),
  foreign key (business_id, payment_id) references payments (business_id, id),
  foreign key (business_id, user_id) references users (business_id, id)
);
create index on supplier_entries (supplier_id, entry_date, seq);

create function apply_supplier_entry() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update suppliers set balance = balance + new.amount where id = new.supplier_id and business_id = new.business_id;
  if not found then raise exception 'supplier not found'; end if;
  return new;
end $$;
create trigger supplier_entries_apply before insert on supplier_entries for each row execute function apply_supplier_entry();

---------------------------------------------------------------- rights

do $$
declare t text; r text;
begin
  foreach t in array array['drivers', 'vehicles', 'purchase_returns', 'purchase_return_items', 'supplier_entries'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_business on %I to shop_app using (business_id = current_business()) with check (business_id = current_business())', t);
    execute format('revoke all on %I from public', t);
    execute format('grant select, insert on %I to shop_app', t);
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if exists (select 1 from pg_roles where rolname = r) then execute format('revoke all on %I from %I', t, r); end if;
    end loop;
  end loop;
  revoke all on function apply_supplier_entry() from public;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on function apply_supplier_entry() from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
    end if;
  end loop;
end $$;
grant update (name, phone) on drivers to shop_app;
