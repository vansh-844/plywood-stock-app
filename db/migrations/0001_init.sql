-- First version of the shop database.
--
-- Rules this file enforces, so that a mistake in app code cannot break them:
--   * Every row belongs to one business. Row-level security hides other businesses' rows, and
--     foreign keys include business_id, so a row can never point at another business's row.
--   * Money is whole paise (bigint). Quantities are numeric with 3 decimals. Never float.
--   * stock_movements, customer_entries and change_log are append-only for the app.
--   * stock_items.qty and customers.balance are kept by triggers. The app has no right to write them.
--   * Bills, credit notes and payments can be cancelled but never deleted or re-priced.
--
-- The app connects as shop_app (created by scripts/migrate.ts), which owns nothing and
-- cannot bypass row-level security.

create function current_business() returns uuid language sql stable as
$$ select nullif(current_setting('app.business_id', true), '')::uuid $$;

---------------------------------------------------------------- business and people

create table businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  address text not null default '',
  phone text not null default '',
  gstin text check (gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  state_code text not null check (state_code ~ '^[0-9]{2}$'),
  -- Up to 2 characters, so that 'CN' + prefix + '/26-27/99999' stays within GST's 16.
  bill_prefix text not null default '' check (bill_prefix ~ '^[A-Z0-9]{0,2}$'),
  bill_footer text not null default '',
  default_credit_limit bigint not null default 2500000 check (default_credit_limit >= 0),
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  name text not null check (btrim(name) <> ''),
  role text not null check (role in ('owner', 'worker')),
  phone text unique check (phone ~ '^[0-9]{10}$'),      -- owners sign in with this
  password_hash text,
  pin_hash text,
  max_discount_bp int not null default 500 check (max_discount_bp between 0 and 10000),
  max_credit_per_bill bigint check (max_credit_per_bill >= 0),   -- null: only the customer's limit applies
  can_pay_out boolean not null default false,
  active boolean not null default true,
  failed_tries int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  check (role <> 'owner' or (phone is not null and password_hash is not null))
);

create table devices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  label text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (business_id, id)
);

create table device_codes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  code_hash text not null unique,
  label text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  user_id uuid not null,
  device_id uuid not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz,
  foreign key (business_id, user_id) references users (business_id, id),
  foreign key (business_id, device_id) references devices (business_id, id)
);

---------------------------------------------------------------- products and stock

create table products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  name text not null check (btrim(name) <> ''),
  category text not null default '',
  brand text not null default '',
  grade text not null default '',
  thickness_mm numeric(8,2) check (thickness_mm > 0),
  unit text not null check (unit in ('sqft', 'each')),
  dim_unit text check (dim_unit in ('ft', 'in')),
  word text not null default 'piece',            -- sheet, door, piece, box, kg
  uqc text not null default 'NOS',               -- unit code for the GST file
  allow_fraction boolean not null default false, -- true for things sold by weight or length
  rate bigint not null check (rate >= 0),        -- paise per sq ft or each, before tax
  gst_bp int not null check (gst_bp between 0 and 10000),
  hsn text not null default '' check (hsn ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})?$'),
  last_cost bigint check (last_cost >= 0),       -- paise per sq ft or each. Owners only
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  check ((unit = 'sqft') = (dim_unit is not null)),
  check (unit = 'each' or not allow_fraction)
);

-- One row per size. Products sold by piece have exactly one row, without a size.
create table stock_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  product_id uuid not null,
  length numeric(8,2) check (length > 0),
  width numeric(8,2) check (width > 0),
  low_level numeric(12,3) check (low_level >= 0),
  qty numeric(12,3) not null default 0,          -- kept by trigger
  active boolean not null default true,
  unique (business_id, id),
  unique nulls not distinct (product_id, length, width),
  check ((length is null) = (width is null)),
  foreign key (business_id, product_id) references products (business_id, id)
);

---------------------------------------------------------------- customers and suppliers

create table customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  name text not null check (btrim(name) <> ''),
  phone text not null default '',
  address text not null default '',
  gstin text check (gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  state_code text check (state_code ~ '^[0-9]{2}$'),
  credit_limit bigint not null check (credit_limit >= 0),
  balance bigint not null default 0,             -- kept by trigger. Above 0: they owe the shop
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  name text not null check (btrim(name) <> ''),
  phone text not null default '',
  address text not null default '',
  gstin text check (gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

---------------------------------------------------------------- numbering

create table counters (
  business_id uuid not null references businesses,
  kind text not null check (kind in ('bill', 'credit_note', 'receipt', 'voucher')),
  fy text not null check (fy ~ '^[0-9]{2}-[0-9]{2}$'),
  next int not null default 1 check (next > 0),
  primary key (business_id, kind, fy)
);

---------------------------------------------------------------- bills

create table bills (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  request_id uuid not null,                      -- made by the browser, stops double bills
  number text not null check (length(number) <= 16),
  fy text not null,
  seq int not null,
  bill_date date not null,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  approved_by uuid,
  approved_for text,
  customer_id uuid,
  -- Copied at the time of sale, so an old bill never changes
  customer_name text not null default '',
  customer_phone text not null default '',
  customer_address text not null default '',
  customer_gstin text,
  place_state text not null check (place_state ~ '^[0-9]{2}$'),
  inter_state boolean not null,
  gross bigint not null check (gross >= 0),
  line_discount bigint not null check (line_discount >= 0),
  bill_discount bigint not null check (bill_discount >= 0),
  taxable bigint not null check (taxable >= 0),
  cgst bigint not null check (cgst >= 0),
  sgst bigint not null check (sgst >= 0),
  igst bigint not null check (igst >= 0),
  round_off bigint not null,
  total bigint not null check (total >= 0),
  paid bigint not null check (paid >= 0),
  credit bigint not null check (credit >= 0),
  discount_bp int not null,
  note text not null default '',
  copied_from uuid,
  status text not null default 'ok' check (status in ('ok', 'cancelled')),
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  unique (business_id, id),
  unique (business_id, request_id),
  unique (business_id, number),
  unique (business_id, fy, seq),
  check (taxable = gross - line_discount - bill_discount),
  check (total = taxable + cgst + sgst + igst + round_off),
  check (total = paid + credit),
  check (credit = 0 or customer_id is not null),
  check ((status = 'cancelled') = (cancelled_at is not null and cancel_reason is not null)),
  foreign key (business_id, customer_id) references customers (business_id, id),
  foreign key (business_id, created_by) references users (business_id, id),
  foreign key (business_id, approved_by) references users (business_id, id),
  foreign key (business_id, cancelled_by) references users (business_id, id),
  foreign key (business_id, copied_from) references bills (business_id, id)
);
create index on bills (business_id, bill_date);
create index on bills (business_id, customer_id);

create table bill_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  bill_id uuid not null,
  line_no int not null,
  product_id uuid not null,
  stock_item_id uuid,                            -- what left the stock. Null: made to order
  stock_qty numeric(12,3) not null check (stock_qty >= 0),
  cut boolean not null default false,            -- size differs from the stock it came from
  name text not null,
  hsn text not null,
  unit text not null,
  word text not null,
  uqc text not null,
  dim_unit text,
  length numeric(8,2),
  width numeric(8,2),
  qty numeric(12,3) not null check (qty > 0),
  rate bigint not null check (rate >= 0),
  list_rate bigint not null,
  gross bigint not null check (gross >= 0),
  discount bigint not null check (discount >= 0),        -- on this line
  bill_discount bigint not null check (bill_discount >= 0), -- this line's share of the bill discount
  taxable bigint not null check (taxable >= 0),
  gst_bp int not null,
  cgst bigint not null,
  sgst bigint not null,
  igst bigint not null,
  cost bigint,                                   -- owners only
  unique (business_id, id),
  unique (bill_id, line_no),
  check (taxable = gross - discount - bill_discount),
  check (stock_item_id is not null or stock_qty = 0),
  foreign key (business_id, bill_id) references bills (business_id, id),
  foreign key (business_id, product_id) references products (business_id, id),
  foreign key (business_id, stock_item_id) references stock_items (business_id, id)
);
create index on bill_items (business_id, product_id);

---------------------------------------------------------------- returns

create table credit_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  request_id uuid not null,
  number text not null check (length(number) <= 16),
  fy text not null,
  seq int not null,
  note_date date not null,
  bill_id uuid not null,
  customer_id uuid,
  reason text not null default '',
  settle text not null check (settle in ('balance', 'refund')),
  taxable bigint not null,
  cgst bigint not null,
  sgst bigint not null,
  igst bigint not null,
  round_off bigint not null,
  total bigint not null check (total >= 0),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  approved_by uuid,
  unique (business_id, id),
  unique (business_id, request_id),
  unique (business_id, number),
  unique (business_id, fy, seq),
  check (total = taxable + cgst + sgst + igst + round_off),
  check (settle = 'refund' or customer_id is not null),
  foreign key (business_id, bill_id) references bills (business_id, id),
  foreign key (business_id, customer_id) references customers (business_id, id),
  foreign key (business_id, created_by) references users (business_id, id),
  foreign key (business_id, approved_by) references users (business_id, id)
);
create index on credit_notes (business_id, note_date);
create index on credit_notes (bill_id);

create table credit_note_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  credit_note_id uuid not null,
  bill_item_id uuid not null,
  qty numeric(12,3) not null check (qty > 0),
  restock boolean not null,
  taxable bigint not null,
  cgst bigint not null,
  sgst bigint not null,
  igst bigint not null,
  unique (credit_note_id, bill_item_id),
  foreign key (business_id, credit_note_id) references credit_notes (business_id, id),
  foreign key (business_id, bill_item_id) references bill_items (business_id, id)
);
create index on credit_note_items (bill_item_id);

---------------------------------------------------------------- money in and out

create table payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  request_id uuid not null,                      -- shared by all lines saved together
  line_no int not null default 0,
  number text check (length(number) <= 16),      -- receipt or voucher number. Null when paid with a bill
  direction text not null check (direction in ('in', 'out')),
  customer_id uuid,
  supplier_id uuid,
  amount bigint not null check (amount > 0),
  method text not null check (method in ('cash', 'upi', 'bank', 'cheque')),
  paid_on date not null,
  note text not null default '',
  bill_id uuid,
  credit_note_id uuid,
  at_sale boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  status text not null default 'ok' check (status in ('ok', 'cancelled')),
  cancelled_on date,
  cancelled_by uuid,
  cancel_reason text,
  unique (business_id, id),
  unique (business_id, request_id, line_no),
  unique (business_id, number),
  check (customer_id is null or supplier_id is null),
  check (supplier_id is null or direction = 'out'),
  -- Someone must be named, except a walk-in paying for or returning a bill
  check (customer_id is not null or supplier_id is not null or bill_id is not null),
  check ((status = 'cancelled') = (cancelled_on is not null and cancel_reason is not null)),
  foreign key (business_id, customer_id) references customers (business_id, id),
  foreign key (business_id, supplier_id) references suppliers (business_id, id),
  foreign key (business_id, bill_id) references bills (business_id, id),
  foreign key (business_id, credit_note_id) references credit_notes (business_id, id),
  foreign key (business_id, created_by) references users (business_id, id),
  foreign key (business_id, cancelled_by) references users (business_id, id)
);
create index on payments (business_id, paid_on);
create index on payments (business_id, cancelled_on) where cancelled_on is not null;
create index on payments (business_id, customer_id);
create index on payments (business_id, supplier_id);
create index on payments (bill_id);

---------------------------------------------------------------- goods in

create table purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  request_id uuid not null,
  supplier_id uuid not null,
  supplier_bill_no text not null default '',
  received_on date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid not null,
  status text not null default 'ok' check (status in ('ok', 'cancelled')),
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  unique (business_id, id),
  unique (business_id, request_id),
  foreign key (business_id, supplier_id) references suppliers (business_id, id),
  foreign key (business_id, created_by) references users (business_id, id),
  foreign key (business_id, cancelled_by) references users (business_id, id)
);
create index on purchases (business_id, received_on);

create table purchase_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  purchase_id uuid not null,
  line_no int not null,
  stock_item_id uuid not null,
  qty numeric(12,3) not null check (qty > 0),
  cost bigint check (cost >= 0),                 -- paise per sq ft or each, before tax. Owners only
  unique (business_id, id),
  foreign key (business_id, purchase_id) references purchases (business_id, id),
  foreign key (business_id, stock_item_id) references stock_items (business_id, id)
);
create index on purchase_items (purchase_id);

---------------------------------------------------------------- append-only history

create table stock_movements (
  seq bigint generated always as identity primary key,
  business_id uuid not null references businesses,
  stock_item_id uuid not null,
  delta numeric(12,3) not null check (delta <> 0),
  qty_after numeric(12,3) not null,              -- filled by trigger
  kind text not null check (kind in ('opening', 'sale', 'sale_cancel', 'return', 'goods_in', 'goods_in_cancel', 'correction')),
  bill_id uuid,
  credit_note_id uuid,
  purchase_id uuid,
  reason text not null default '',
  user_id uuid not null,
  at timestamptz not null default now(),
  foreign key (business_id, stock_item_id) references stock_items (business_id, id),
  foreign key (business_id, bill_id) references bills (business_id, id),
  foreign key (business_id, credit_note_id) references credit_notes (business_id, id),
  foreign key (business_id, purchase_id) references purchases (business_id, id),
  foreign key (business_id, user_id) references users (business_id, id)
);
create index on stock_movements (stock_item_id, seq);

create table customer_entries (
  seq bigint generated always as identity primary key,
  business_id uuid not null references businesses,
  customer_id uuid not null,
  entry_date date not null,
  kind text not null check (kind in ('opening', 'bill', 'bill_cancel', 'credit_note', 'payment_in', 'payment_out', 'payment_cancel')),
  amount bigint not null check (amount <> 0),    -- above 0 raises what they owe
  bill_id uuid,
  credit_note_id uuid,
  payment_id uuid,
  user_id uuid not null,
  at timestamptz not null default now(),
  foreign key (business_id, customer_id) references customers (business_id, id),
  foreign key (business_id, bill_id) references bills (business_id, id),
  foreign key (business_id, credit_note_id) references credit_notes (business_id, id),
  foreign key (business_id, payment_id) references payments (business_id, id),
  foreign key (business_id, user_id) references users (business_id, id)
);
create index on customer_entries (customer_id, entry_date, seq);

create table change_log (
  seq bigint generated always as identity primary key,
  business_id uuid not null references businesses,
  at timestamptz not null default now(),
  user_id uuid,
  user_name text not null,
  action text not null,
  subject_id uuid,
  link text not null default '',
  summary text not null,
  detail jsonb
);
create index on change_log (business_id, seq);

create function apply_stock_movement() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update stock_items set qty = qty + new.delta
   where id = new.stock_item_id and business_id = new.business_id
   returning qty into new.qty_after;
  if not found then raise exception 'stock item not found'; end if;
  return new;
end $$;
create trigger stock_movements_apply before insert on stock_movements
  for each row execute function apply_stock_movement();

create function apply_customer_entry() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update customers set balance = balance + new.amount
   where id = new.customer_id and business_id = new.business_id;
  if not found then raise exception 'customer not found'; end if;
  return new;
end $$;
create trigger customer_entries_apply before insert on customer_entries
  for each row execute function apply_customer_entry();

---------------------------------------------------------------- held bills, approvals, day end

create table held_bills (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  user_id uuid not null,
  label text not null,
  total bigint not null default 0,
  draft jsonb not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, user_id) references users (business_id, id)
);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  held_id uuid,
  requested_by uuid not null,
  content_hash text not null,                    -- the OK is only good for this exact bill
  reasons jsonb not null,
  headline text not null,
  facts text not null,
  status text not null default 'waiting' check (status in ('waiting', 'allowed', 'refused', 'used')),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  bill_id uuid,
  unique (business_id, id),
  foreign key (held_id) references held_bills (id) on delete set null,
  foreign key (business_id, requested_by) references users (business_id, id),
  foreign key (business_id, decided_by) references users (business_id, id),
  foreign key (business_id, bill_id) references bills (business_id, id)
);
create index on approvals (business_id, status);

create table day_closings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  day date not null,
  opening_cash bigint not null check (opening_cash >= 0),
  expected bigint not null,
  counted bigint not null check (counted >= 0),
  left_in_drawer bigint not null check (left_in_drawer >= 0),
  note text not null default '',
  closed_by uuid not null,
  closed_at timestamptz not null default now(),
  unique (business_id, day),
  foreign key (business_id, closed_by) references users (business_id, id)
);

-- Not tied to a business: when the last backup and the last books check ran.
create table system_status (
  key text primary key,
  value text not null,
  at timestamptz not null default now()
);

---------------------------------------------------------------- sign-in lookups
-- These run before the business is known, so they step around row-level security in a
-- narrow way: each needs a secret or a phone number and returns only what sign-in needs.

create function auth_owner_by_phone(p_phone text)
returns table (business_id uuid, user_id uuid)
language sql stable security definer set search_path = public, pg_temp as
$$ select u.business_id, u.id from users u where u.phone = p_phone and u.role = 'owner' and u.active $$;

create function auth_device(p_hash text)
returns table (business_id uuid, device_id uuid)
language sql stable security definer set search_path = public, pg_temp as
$$ select d.business_id, d.id from devices d where d.token_hash = p_hash and d.revoked_at is null $$;

create function auth_use_device_code(p_hash text)
returns table (business_id uuid, label text)
language sql security definer set search_path = public, pg_temp as
$$ update device_codes c set used_at = now()
    where c.code_hash = p_hash and c.used_at is null and c.expires_at > now()
    returning c.business_id, c.label $$;

create function auth_session(p_hash text, p_device_hash text)
returns table (business_id uuid, session_id uuid, user_id uuid, device_id uuid)
language sql stable security definer set search_path = public, pg_temp as
$$ select s.business_id, s.id, s.user_id, s.device_id
     from sessions s
     join users u on u.id = s.user_id and u.active
     join devices d on d.id = s.device_id and d.revoked_at is null and d.token_hash = p_device_hash
    where s.token_hash = p_hash and s.ended_at is null and s.expires_at > now() $$;

---------------------------------------------------------------- row-level security

do $$
declare t text;
begin
  foreach t in array array['users','devices','device_codes','sessions','products','stock_items','customers',
    'suppliers','counters','bills','bill_items','credit_notes','credit_note_items','payments','purchases',
    'purchase_items','stock_movements','customer_entries','change_log','held_bills','approvals','day_closings']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_business on %I to shop_app using (business_id = current_business()) with check (business_id = current_business())', t);
  end loop;
end $$;
alter table businesses enable row level security;
create policy own_business on businesses to shop_app using (id = current_business()) with check (id = current_business());
alter table system_status enable row level security;
create policy readable on system_status for select to shop_app using (true);

---------------------------------------------------------------- what the app may do
-- Tables are closed first, then opened one right at a time. No delete anywhere except held_bills.

revoke all on all tables in schema public from public;
revoke all on all functions in schema public from public;
grant usage on schema public to shop_app;
grant select on all tables in schema public to shop_app;
revoke select on table schema_migrations from shop_app;
grant execute on function current_business(), auth_owner_by_phone(text), auth_device(text),
  auth_use_device_code(text), auth_session(text, text) to shop_app;

grant insert on users, devices, device_codes, sessions, products, stock_items, customers, suppliers,
  counters, bills, bill_items, credit_notes, credit_note_items, payments, purchases, purchase_items,
  stock_movements, customer_entries, change_log, held_bills, approvals, day_closings to shop_app;

grant update (name, address, phone, gstin, state_code, bill_prefix, bill_footer, default_credit_limit) on businesses to shop_app;
grant update (name, phone, password_hash, pin_hash, max_discount_bp, max_credit_per_bill, can_pay_out, active,
  failed_tries, locked_until) on users to shop_app;
grant update (label, revoked_at) on devices to shop_app;
grant update (ended_at) on sessions to shop_app;
grant update (name, category, brand, grade, thickness_mm, word, uqc, allow_fraction, rate, gst_bp, hsn, last_cost, active) on products to shop_app;
grant update (low_level, active) on stock_items to shop_app;
grant update (name, phone, address, gstin, state_code, credit_limit, active) on customers to shop_app;
grant update (name, phone, address, gstin) on suppliers to shop_app;
grant update (next) on counters to shop_app;
grant update (status, cancelled_at, cancelled_by, cancel_reason) on bills to shop_app;
grant update (status, cancelled_on, cancelled_by, cancel_reason) on payments to shop_app;
grant update (status, cancelled_at, cancelled_by, cancel_reason) on purchases to shop_app;
grant update (cost) on purchase_items to shop_app;
grant update (status, decided_by, decided_at, bill_id, held_id) on approvals to shop_app;
grant update (label, total, draft) on held_bills to shop_app;
grant delete on held_bills to shop_app;

-- Supabase gives its web-facing roles access to new tables. The app does not use them.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all functions in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
    end if;
  end loop;
end $$;
