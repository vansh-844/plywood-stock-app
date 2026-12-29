-- The super admin: opens new shops and has the owner's rights in every shop.
--
-- A super admin belongs to no shop, so these two tables have no business_id. The app's login has no
-- right at all on them. It can only call the functions below. Each admin_* function first checks the
-- secret of a super admin's sign-in, so a mistake in a shop's page can never list or change other shops.
-- Inside a shop the super admin works through a row in that shop's users table (role 'admin'), under the
-- same row-level security as everyone, so the shop's history shows who did it.

create table admins (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  phone text not null unique check (phone ~ '^[0-9]{10}$'),
  password_hash text not null,
  failed_tries int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references admins,
  open_shop uuid references businesses,          -- the shop they are working in now
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz
);

alter table admins enable row level security;
alter table admin_sessions enable row level security;

alter table businesses add column active boolean not null default true;

alter table users add column admin_id uuid references admins;
alter table users drop constraint users_role_check;
alter table users add constraint users_role_check check (role in ('owner', 'worker', 'admin'));
-- No phone, password or PIN: this row can never be used to sign in
alter table users add constraint users_admin_check check (
  (role = 'admin') = (admin_id is not null)
  and (role <> 'admin' or (phone is null and password_hash is null and pin_hash is null)));
alter table users add unique (business_id, admin_id);
-- The app may add owners and workers, but not a super admin's row
revoke insert on users from shop_app;
grant insert (business_id, name, role, phone, password_hash, pin_hash, max_discount_bp, max_credit_per_bill, can_pay_out, active) on users to shop_app;

---------------------------------------------------------------- signing in

-- Counts a try before the password is checked, so many tries at the same moment do not get past the limit.
-- No row: nobody has this number. No hash: locked.
create function auth_admin_try(p_phone text, p_max int, p_minutes int)
returns table (admin_id uuid, password_hash text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare a admins;
begin
  select * into a from admins where phone = p_phone for update;
  if not found then return; end if;
  if a.locked_until > now() then return query select a.id, null::text; return; end if;
  update admins set failed_tries = case when a.failed_tries + 1 >= p_max then 0 else a.failed_tries + 1 end,
    locked_until = case when a.failed_tries + 1 >= p_max then now() + make_interval(mins => p_minutes) end where id = a.id;
  return query select a.id, a.password_hash;
end $$;

-- After a right password. The hash that was checked must still be the one stored.
create function auth_admin_start(p_admin uuid, p_hash text, p_token text, p_hours int) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update admins set failed_tries = 0, locked_until = null where id = p_admin and password_hash = p_hash;
  if not found then return false; end if;
  insert into admin_sessions (admin_id, token_hash, expires_at) values (p_admin, p_token, now() + make_interval(hours => p_hours));
  return true;
end $$;

create function auth_admin_session(p_token text)
returns table (admin_id uuid, name text, phone text, business_id uuid, user_id uuid)
language sql stable security definer set search_path = public, pg_temp as
$$ select a.id, a.name, a.phone, s.open_shop, u.id
     from admin_sessions s join admins a on a.id = s.admin_id
     left join users u on u.business_id = s.open_shop and u.admin_id = a.id and u.active
    where s.token_hash = p_token and s.ended_at is null and s.expires_at > now() $$;

---------------------------------------------------------------- only used by the functions below

create function admin_by_token(p_token text) returns admins
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a admins;
begin
  select x.* into a from admin_sessions s join admins x on x.id = s.admin_id
   where s.token_hash = p_token and s.ended_at is null and s.expires_at > now();
  if not found then raise exception 'not a super admin'; end if;
  return a;
end $$;

-- The super admin's row in one shop
create function admin_user_in(a admins, p_shop uuid) returns uuid
language sql security definer set search_path = public, pg_temp as
$$ insert into users (business_id, name, role, admin_id) values (p_shop, a.name || ' (super admin)', 'admin', a.id)
   on conflict (business_id, admin_id) do update set name = excluded.name, active = true returning id $$;

create function admin_note(a admins, p_shop uuid, p_action text, p_summary text, p_subject uuid) returns void
language sql security definer set search_path = public, pg_temp as
$$ insert into change_log (business_id, user_id, user_name, action, summary, subject_id)
   values (p_shop, admin_user_in(a, p_shop), a.name || ' (super admin)', p_action, p_summary, p_subject) $$;

---------------------------------------------------------------- what a super admin can do outside a shop

create function admin_sign_out(p_token text) returns void
language sql security definer set search_path = public, pg_temp as
$$ update admin_sessions set ended_at = now() where token_hash = p_token and ended_at is null $$;

create function admin_change_password(p_token text, p_hash text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a admins := admin_by_token(p_token);
begin
  update admins set password_hash = p_hash where id = a.id;
  update admin_sessions set ended_at = now() where admin_id = a.id and token_hash <> p_token and ended_at is null;
end $$;

create function admin_shops(p_token text)
returns table (id uuid, name text, state_code text, active boolean, created_at timestamptz, owners text, last_bill date)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform admin_by_token(p_token);
  return query select b.id, b.name, b.state_code, b.active, b.created_at,
      (select string_agg(u.name, ', ' order by u.name) from users u where u.business_id = b.id and u.role = 'owner' and u.active),
      (select max(x.bill_date) from bills x where x.business_id = b.id)
    from businesses b order by b.active desc, lower(b.name), b.created_at;
end $$;

create function admin_owners(p_token text, p_shop uuid)
returns table (id uuid, name text, phone text, active boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform admin_by_token(p_token);
  return query select u.id, u.name, u.phone, u.active from users u
    where u.business_id = p_shop and u.role = 'owner' order by u.active desc, lower(u.name), u.id;
end $$;

-- p_shop is made by the screen, so a repeated save finds the shop that is already there
create function admin_create_shop(p_token text, p_shop uuid, p_name text, p_state text, p_owner text, p_phone text, p_password text, p_pin text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a admins := admin_by_token(p_token);
begin
  insert into businesses (id, name, state_code) values (p_shop, p_name, p_state) on conflict (id) do nothing;
  if not found then return; end if;
  insert into users (business_id, name, role, phone, password_hash, pin_hash) values (p_shop, p_owner, 'owner', p_phone, p_password, p_pin);
  perform admin_note(a, p_shop, 'shop', 'Opened the shop ' || p_name || ' with ' || p_owner || ' as owner', p_shop);
end $$;

-- p_user null: a new owner. p_password and p_pin null: no change
create function admin_save_owner(p_token text, p_shop uuid, p_user uuid, p_name text, p_phone text, p_password text, p_pin text, p_active boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare a admins := admin_by_token(p_token); old users; v_id uuid := p_user;
begin
  if p_user is null then
    insert into users (business_id, name, role, phone, password_hash, pin_hash, active)
      values (p_shop, p_name, 'owner', p_phone, p_password, p_pin, p_active) returning id into v_id;
    perform admin_note(a, p_shop, 'people', 'Added ' || p_name || ' as owner', v_id);
    return true;
  end if;
  select * into old from users where id = p_user and business_id = p_shop and role = 'owner' for update;
  if not found then return false; end if;
  update users set name = p_name, phone = p_phone, password_hash = coalesce(p_password, password_hash), pin_hash = coalesce(p_pin, pin_hash),
    active = p_active, failed_tries = 0, locked_until = null where id = p_user;
  if p_password is not null or not p_active then
    update sessions set ended_at = now() where user_id = p_user and ended_at is null;
  end if;
  perform admin_note(a, p_shop, 'people', 'Changed owner ' || p_name
    || case when old.name <> p_name then ', was ' || old.name else '' end
    || case when old.phone <> p_phone then ', new phone number' else '' end
    || case when p_password is not null then ', new password' else '' end
    || case when p_pin is not null then ', new PIN' else '' end
    || case when old.active and not p_active then ', can no longer sign in' when p_active and not old.active then ', can sign in again' else '' end, v_id);
  return true;
end $$;

create function admin_set_shop_active(p_token text, p_shop uuid, p_active boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare a admins := admin_by_token(p_token);
begin
  update businesses set active = p_active where id = p_shop and active <> p_active;
  if found then perform admin_note(a, p_shop, 'shop', case when p_active then 'Switched the shop on' else 'Switched the shop off. Nobody in the shop can sign in' end, p_shop); end if;
  return exists (select 1 from businesses where id = p_shop);
end $$;

create function admin_open_shop(p_token text, p_shop uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare a admins := admin_by_token(p_token);
begin
  if not exists (select 1 from businesses where id = p_shop) then return false; end if;
  perform admin_user_in(a, p_shop);
  update admin_sessions set open_shop = p_shop where token_hash = p_token;
  return true;
end $$;

---------------------------------------------------------------- a shop that is switched off

create or replace function auth_session(p_hash text, p_device_hash text)
returns table (business_id uuid, session_id uuid, user_id uuid, device_id uuid)
language sql stable security definer set search_path = public, pg_temp as
$$ select s.business_id, s.id, s.user_id, s.device_id
     from sessions s
     join businesses b on b.id = s.business_id and b.active
     join users u on u.id = s.user_id and u.active
     join devices d on d.id = s.device_id and d.revoked_at is null and d.token_hash = p_device_hash
    where s.token_hash = p_hash and s.ended_at is null and s.expires_at > now() $$;

---------------------------------------------------------------- rights

revoke all on admins, admin_sessions from public, shop_app;
-- New functions are open to everyone until this. The three helpers stay closed to the app too
do $$
declare f regprocedure; r text;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'admin\_%' or p.proname like 'auth\_%') loop
    execute format('revoke all on function %s from public', f);
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if exists (select 1 from pg_roles where rolname = r) then execute format('revoke all on function %s from %I', f, r); end if;
    end loop;
  end loop;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = r) then execute format('revoke all on admins, admin_sessions from %I', r); end if;
  end loop;
end $$;
grant execute on function auth_admin_try(text, int, int), auth_admin_start(uuid, text, text, int), auth_admin_session(text),
  admin_sign_out(text), admin_change_password(text, text), admin_shops(text), admin_owners(text, uuid),
  admin_create_shop(text, uuid, text, text, text, text, text, text), admin_save_owner(text, uuid, uuid, text, text, text, text, boolean),
  admin_set_shop_active(text, uuid, boolean), admin_open_shop(text, uuid) to shop_app;
