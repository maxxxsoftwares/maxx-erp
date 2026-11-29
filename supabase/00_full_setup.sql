-- ==========================================================================
-- MAXX ERP — full setup for a BRAND NEW Supabase project
-- ==========================================================================
-- Run this entire file in one go, in the SQL Editor, on a fresh project.
-- It is everything from every individual file in this folder, already put in
-- the order they depend on each other, so nothing gets missed or run out of
-- order (which is what caused the 'Capital Account group is missing' and
-- 'permission denied for table' errors earlier).
--
-- After this finishes without error:
--   1. Authentication -> Users -> Add user (tick Auto Confirm User).
--   2. Run: insert into profiles (id, name, is_super_admin)
--            select id, 'Super Admin', true from auth.users where email = 'you@example.com';
--   3. Sign in at /superadmin.
--
-- The individual files in this folder are kept as-is and still work for
-- applying ONE new change to a project that's already running; use this
-- combined file only for a fresh/empty project.
-- ==========================================================================

-- -------------------------------------------------------------------------
-- FROM: 000_grants.sql
-- -------------------------------------------------------------------------
-- Run this FIRST, before schema.sql, on every new Supabase project.
-- Tables created directly in the SQL Editor (as all of this project's tables are) don't
-- automatically get Supabase's usual grants the way tables made through the dashboard's
-- Table Editor do. Without this, even the service_role key gets "permission denied for
-- table ..." errors, because Postgres checks GRANTs separately from Row Level Security
-- (service_role bypasses RLS policies, but still needs the underlying table privilege).
grant usage on schema public to service_role, anon, authenticated;
grant all on all tables in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to service_role, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to service_role, authenticated;

-- -------------------------------------------------------------------------
-- FROM: schema.sql
-- -------------------------------------------------------------------------
-- MAXX ERP foundation: run in Supabase > SQL Editor
create table tenants (
  id uuid primary key default gen_random_uuid(),
  code text unique not null check (code ~ '^[a-z0-9]{3,20}$'),
  name text not null,
  setup_type text not null check (setup_type in ('jewellery','general','girvi_loan','accounts_only')),
  status text not null default 'active' check (status in ('active','suspended','expired')),
  expiry_date date,
  user_limit int not null default 5,
  created_at timestamptz default now()
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  tenant_id uuid references tenants(id) on delete cascade,
  name text not null,
  mobile text,
  role text not null default 'owner' check (role in ('owner','manager','salesman','accountant','karigar')),
  is_super_admin boolean not null default false,
  created_at timestamptz default now()
);

create table tenant_modules (
  tenant_id uuid references tenants(id) on delete cascade,
  module_key text not null,
  enabled boolean not null default true,
  primary key (tenant_id, module_key)
);

-- helpers (security definer avoids RLS recursion)
create function public.my_tenant() returns uuid language sql stable security definer set search_path = public
as $$ select tenant_id from profiles where id = auth.uid() $$;
create function public.is_super() returns boolean language sql stable security definer set search_path = public
as $$ select coalesce((select is_super_admin from profiles where id = auth.uid()), false) $$;

alter table tenants enable row level security;
alter table profiles enable row level security;
alter table tenant_modules enable row level security;

create policy "super all tenants" on tenants for all using (is_super()) with check (is_super());
create policy "own tenant read" on tenants for select using (id = my_tenant());
create policy "super all profiles" on profiles for all using (is_super()) with check (is_super());
create policy "own profile read" on profiles for select using (id = auth.uid() or tenant_id = my_tenant());
create policy "super all modules" on tenant_modules for all using (is_super()) with check (is_super());
create policy "own modules read" on tenant_modules for select using (tenant_id = my_tenant());

-- Pattern for EVERY future business table (ledgers, vouchers, items, tags...):
--   tenant_id uuid not null default my_tenant() references tenants(id)
--   alter table X enable row level security;
--   create policy "tenant isolation" on X for all
--     using (tenant_id = my_tenant()) with check (tenant_id = my_tenant());

-- After creating your own account in Supabase Auth, make yourself super admin:
-- insert into profiles (id, name, is_super_admin) values ('<YOUR-AUTH-USER-UUID>', 'Super Admin', true);

-- -------------------------------------------------------------------------
-- FROM: accounting.sql
-- -------------------------------------------------------------------------
-- Run AFTER schema.sql
alter table tenants add column if not exists gold_trade boolean not null default false;
alter table tenants add column if not exists silver_trade boolean not null default false;

create table account_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  name text not null, nature text not null check (nature in ('asset','liability','income','expense')),
  unique (tenant_id, name)
);
create table ledgers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  name text not null, group_id uuid not null references account_groups(id),
  opening numeric not null default 0 check (opening >= 0),
  opening_type text not null default 'Dr' check (opening_type in ('Dr','Cr')),
  metal text check (metal in ('gold','silver')),
  unique (tenant_id, name)
);
create table vouchers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  vtype text not null check (vtype in ('payment','receipt','journal')),
  vno int not null, vdate date not null, narration text, created_at timestamptz default now(),
  unique (tenant_id, vtype, vno)
);
create table voucher_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  voucher_id uuid not null references vouchers(id) on delete cascade,
  ledger_id uuid not null references ledgers(id),
  dr numeric not null default 0 check (dr >= 0), cr numeric not null default 0 check (cr >= 0),
  metal text, gross_wt numeric, purity numeric, fine_wt numeric, rate numeric
);
create index on voucher_lines (ledger_id);
create index on vouchers (tenant_id, vdate);

do $$ declare x text; begin
  foreach x in array array['account_groups','ledgers','vouchers','voucher_lines'] loop
    execute format('alter table %I enable row level security', x);
    execute format('create policy "tenant isolation" on %I for all using (tenant_id = my_tenant()) with check (tenant_id = my_tenant())', x);
  end loop; end $$;

-- Atomic voucher save; refuses unbalanced entries
create function save_voucher(p jsonb) returns int language plpgsql as $$
declare vid uuid; n int; td numeric; tc numeric; l jsonb; tid uuid := my_tenant();
begin
  select coalesce(sum((x->>'dr')::numeric),0), coalesce(sum((x->>'cr')::numeric),0) into td, tc from jsonb_array_elements(p->'lines') x;
  if td <> tc or td = 0 then raise exception 'Debit and credit must be equal and not zero'; end if;
  select coalesce(max(vno),0)+1 into n from vouchers where tenant_id = tid and vtype = p->>'vtype';
  insert into vouchers(tenant_id,vtype,vno,vdate,narration) values (tid,p->>'vtype',n,(p->>'vdate')::date,p->>'narration') returning id into vid;
  for l in select * from jsonb_array_elements(p->'lines') loop
    insert into voucher_lines(tenant_id,voucher_id,ledger_id,dr,cr,metal,gross_wt,purity,fine_wt,rate)
    values (tid,vid,(l->>'ledger_id')::uuid,(l->>'dr')::numeric,(l->>'cr')::numeric,l->>'metal',
      (l->>'gross_wt')::numeric,(l->>'purity')::numeric,(l->>'fine_wt')::numeric,(l->>'rate')::numeric);
  end loop;
  return n;
end $$;

create function trial_balance(upto date default null)
returns table(ledger_id uuid, name text, grp text, dr numeric, cr numeric, fine_dr numeric, fine_cr numeric)
language sql stable as $$
  select l.id, l.name, g.name,
    (case when l.opening_type='Dr' then l.opening else 0 end) + coalesce(sum(vl.dr),0),
    (case when l.opening_type='Cr' then l.opening else 0 end) + coalesce(sum(vl.cr),0),
    coalesce(sum(case when vl.dr>0 then vl.fine_wt end),0), coalesce(sum(case when vl.cr>0 then vl.fine_wt end),0)
  from ledgers l join account_groups g on g.id = l.group_id
  left join (select x.* from voucher_lines x join vouchers v on v.id = x.voucher_id where upto is null or v.vdate <= upto) vl on vl.ledger_id = l.id
  group by l.id, l.name, g.name, l.opening, l.opening_type order by g.name, l.name
$$;

-- Default groups + Cash, Gold Account, Silver Account (called by server when a business is created)
create function seed_accounts(tid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into account_groups(tenant_id,name,nature) values
   (tid,'Capital Account','liability'),(tid,'Current Liabilities','liability'),(tid,'Sundry Creditors','liability'),
   (tid,'Current Assets','asset'),(tid,'Cash-in-hand','asset'),(tid,'Bank Accounts','asset'),(tid,'Sundry Debtors','asset'),(tid,'Stock-in-hand','asset'),
   (tid,'Sales Accounts','income'),(tid,'Indirect Income','income'),
   (tid,'Purchase Accounts','expense'),(tid,'Direct Expenses','expense'),(tid,'Indirect Expenses','expense')
  on conflict do nothing;
  insert into ledgers(tenant_id,name,group_id,metal)
  select tid, x.n, (select id from account_groups where tenant_id = tid and name = x.g), x.m
  from (values ('Cash','Cash-in-hand',null),('Gold Account','Stock-in-hand','gold'),('Silver Account','Stock-in-hand','silver'),('Profit & Loss A/c','Capital Account',null)) as x(n,g,m)
  on conflict do nothing;
end $$;
revoke all on function seed_accounts(uuid) from public, anon, authenticated;

-- For businesses you already created before this file:
-- select seed_accounts(id) from tenants;

-- -------------------------------------------------------------------------
-- FROM: accounting2.sql
-- -------------------------------------------------------------------------
-- Run after accounting.sql: adds Contra, Sales, Purchase voucher types
alter table vouchers drop constraint vouchers_vtype_check;
alter table vouchers add constraint vouchers_vtype_check check (vtype in ('payment','receipt','journal','contra','sales','purchase'));

-- -------------------------------------------------------------------------
-- FROM: accounting3.sql
-- -------------------------------------------------------------------------
-- Run after accounting2.sql: voucher editing + GST ledgers
create function update_voucher(p jsonb) returns void language plpgsql as $$
declare td numeric; tc numeric; l jsonb; vid uuid := (p->>'id')::uuid; tid uuid := my_tenant();
begin
  select coalesce(sum((x->>'dr')::numeric),0), coalesce(sum((x->>'cr')::numeric),0) into td, tc from jsonb_array_elements(p->'lines') x;
  if td <> tc or td = 0 then raise exception 'Debit and credit must be equal and not zero'; end if;
  update vouchers set vdate = (p->>'vdate')::date, narration = p->>'narration' where id = vid and tenant_id = tid;
  if not found then raise exception 'Voucher not found'; end if;
  delete from voucher_lines where voucher_id = vid;
  for l in select * from jsonb_array_elements(p->'lines') loop
    insert into voucher_lines(tenant_id,voucher_id,ledger_id,dr,cr,metal,gross_wt,purity,fine_wt,rate)
    values (tid,vid,(l->>'ledger_id')::uuid,(l->>'dr')::numeric,(l->>'cr')::numeric,l->>'metal',
      (l->>'gross_wt')::numeric,(l->>'purity')::numeric,(l->>'fine_wt')::numeric,(l->>'rate')::numeric);
  end loop;
end $$;

create function seed_gst(tid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into account_groups(tenant_id,name,nature) values
    (tid,'Duties & Taxes','liability'),(tid,'Sales Accounts','income'),(tid,'Purchase Accounts','expense') on conflict do nothing;
  insert into ledgers(tenant_id,name,group_id)
  select tid, x.n, (select id from account_groups where tenant_id = tid and name = x.g)
  from (values ('Sales','Sales Accounts'),('Purchase','Purchase Accounts'),
    ('Output CGST','Duties & Taxes'),('Output SGST','Duties & Taxes'),('Output IGST','Duties & Taxes'),
    ('Input CGST','Duties & Taxes'),('Input SGST','Duties & Taxes'),('Input IGST','Duties & Taxes')) as x(n,g)
  on conflict do nothing;
end $$;
revoke all on function seed_gst(uuid) from public, anon, authenticated;
-- Existing businesses: select seed_gst(id) from tenants;

-- -------------------------------------------------------------------------
-- FROM: accounting4.sql
-- -------------------------------------------------------------------------
-- Run after accounting3.sql
-- 1. Financial year numbering (April to March)
create function fy_of(d date) returns text language sql immutable as $$
  select case when extract(month from d) >= 4
    then extract(year from d)::int::text || '-' || right((extract(year from d)::int + 1)::text, 2)
    else (extract(year from d)::int - 1)::text || '-' || right(extract(year from d)::int::text, 2) end $$;
alter table vouchers add column if not exists fy text;
update vouchers set fy = fy_of(vdate) where fy is null;
alter table vouchers alter column fy set not null;
alter table vouchers drop constraint if exists vouchers_tenant_id_vtype_vno_key;
alter table vouchers add constraint vouchers_unique_per_fy unique (tenant_id, vtype, fy, vno);

create or replace function save_voucher(p jsonb) returns int language plpgsql as $$
declare vid uuid; n int; td numeric; tc numeric; l jsonb; tid uuid := my_tenant(); f text := fy_of((p->>'vdate')::date);
begin
  select coalesce(sum((x->>'dr')::numeric),0), coalesce(sum((x->>'cr')::numeric),0) into td, tc from jsonb_array_elements(p->'lines') x;
  if td <> tc or td = 0 then raise exception 'Debit and credit must be equal and not zero'; end if;
  perform pg_advisory_xact_lock(hashtext(tid::text || (p->>'vtype') || f));
  select coalesce(max(vno),0)+1 into n from vouchers where tenant_id = tid and vtype = p->>'vtype' and fy = f;
  insert into vouchers(tenant_id,vtype,vno,vdate,narration,fy) values (tid,p->>'vtype',n,(p->>'vdate')::date,p->>'narration',f) returning id into vid;
  for l in select * from jsonb_array_elements(p->'lines') loop
    insert into voucher_lines(tenant_id,voucher_id,ledger_id,dr,cr,metal,gross_wt,purity,fine_wt,rate)
    values (tid,vid,(l->>'ledger_id')::uuid,(l->>'dr')::numeric,(l->>'cr')::numeric,l->>'metal',
      (l->>'gross_wt')::numeric,(l->>'purity')::numeric,(l->>'fine_wt')::numeric,(l->>'rate')::numeric);
  end loop;
  return n;
end $$;

create or replace function update_voucher(p jsonb) returns void language plpgsql as $$
declare td numeric; tc numeric; l jsonb; vid uuid := (p->>'id')::uuid; tid uuid := my_tenant();
        f text := fy_of((p->>'vdate')::date); oldfy text; vt text;
begin
  select coalesce(sum((x->>'dr')::numeric),0), coalesce(sum((x->>'cr')::numeric),0) into td, tc from jsonb_array_elements(p->'lines') x;
  if td <> tc or td = 0 then raise exception 'Debit and credit must be equal and not zero'; end if;
  select fy, vtype into oldfy, vt from vouchers where id = vid and tenant_id = tid;
  if not found then raise exception 'Voucher not found'; end if;
  if oldfy <> f then
    perform pg_advisory_xact_lock(hashtext(tid::text || vt || f));
    update vouchers set fy = f, vno = (select coalesce(max(vno),0)+1 from vouchers where tenant_id = tid and vtype = vt and fy = f) where id = vid;
  end if;
  update vouchers set vdate = (p->>'vdate')::date, narration = p->>'narration' where id = vid;
  delete from voucher_lines where voucher_id = vid;
  for l in select * from jsonb_array_elements(p->'lines') loop
    insert into voucher_lines(tenant_id,voucher_id,ledger_id,dr,cr,metal,gross_wt,purity,fine_wt,rate)
    values (tid,vid,(l->>'ledger_id')::uuid,(l->>'dr')::numeric,(l->>'cr')::numeric,l->>'metal',
      (l->>'gross_wt')::numeric,(l->>'purity')::numeric,(l->>'fine_wt')::numeric,(l->>'rate')::numeric);
  end loop;
end $$;

-- 2. Closing stock valuation, bank reconciliation, GSTIN, company details
create table stock_valuation (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  as_on date not null, amount numeric not null check (amount >= 0), note text, created_at timestamptz default now()
);
create table company_profile (
  tenant_id uuid primary key default my_tenant() references tenants(id) on delete cascade,
  gstin text, pan text, address text, phone text
);
alter table voucher_lines add column if not exists bank_date date;
alter table ledgers add column if not exists gstin text;
do $$ declare x text; begin
  foreach x in array array['stock_valuation','company_profile'] loop
    execute format('alter table %I enable row level security', x);
    execute format('create policy "tenant isolation" on %I for all using (tenant_id = my_tenant()) with check (tenant_id = my_tenant())', x);
  end loop; end $$;

-- 3. Several businesses per login
create table user_tenants (
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  primary key (user_id, tenant_id)
);
alter table user_tenants enable row level security;
create policy "own memberships" on user_tenants for select using (user_id = auth.uid() or is_super());
create policy "member read tenant" on tenants for select using (id in (select tenant_id from user_tenants where user_id = auth.uid()));
insert into user_tenants select id, tenant_id from profiles where tenant_id is not null on conflict do nothing;
create function switch_tenant(tid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from user_tenants where user_id = auth.uid() and tenant_id = tid) then raise exception 'Not allowed'; end if;
  update profiles set tenant_id = tid where id = auth.uid();
end $$;

-- -------------------------------------------------------------------------
-- FROM: groups.sql
-- -------------------------------------------------------------------------
-- Tally's 28 default account groups. Run after accounting4.sql
alter table account_groups add column if not exists parent_id uuid references account_groups(id);
alter table account_groups add column if not exists is_default boolean not null default false;

-- Default groups cannot be renamed or deleted (your own groups can)
create function protect_default_group() returns trigger language plpgsql as $$
begin
  if old.is_default and (tg_op = 'DELETE' or new.name <> old.name) then
    if tg_op = 'DELETE' and not exists (select 1 from tenants where id = old.tenant_id) then return old; end if;
    raise exception 'Default groups cannot be renamed or deleted';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_protect_default_group before update or delete on account_groups for each row execute function protect_default_group();

create function seed_default_groups(tid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update account_groups set name = 'Indirect Incomes' where tenant_id = tid and name = 'Indirect Income'
    and not exists (select 1 from account_groups x where x.tenant_id = tid and x.name = 'Indirect Incomes');
  -- 15 primary groups
  insert into account_groups(tenant_id,name,nature,is_default) values
    (tid,'Branch / Divisions','liability',true),(tid,'Capital Account','liability',true),(tid,'Current Assets','asset',true),
    (tid,'Current Liabilities','liability',true),(tid,'Direct Expenses','expense',true),(tid,'Direct Incomes','income',true),
    (tid,'Fixed Assets','asset',true),(tid,'Indirect Expenses','expense',true),(tid,'Indirect Incomes','income',true),
    (tid,'Investments','asset',true),(tid,'Loans (Liability)','liability',true),(tid,'Misc. Expenses (ASSET)','asset',true),
    (tid,'Purchase Accounts','expense',true),(tid,'Sales Accounts','income',true),(tid,'Suspense A/c','liability',true)
  on conflict (tenant_id, name) do update set is_default = true;
  -- 13 sub-groups
  insert into account_groups(tenant_id,name,nature,is_default,parent_id)
  select tid, s.n, s.nat, true, (select g.id from account_groups g where g.tenant_id = tid and g.name = s.p)
  from (values
    ('Bank Accounts','Current Assets','asset'),('Bank OD A/c','Loans (Liability)','liability'),('Cash-in-hand','Current Assets','asset'),
    ('Deposits (Asset)','Current Assets','asset'),('Duties & Taxes','Current Liabilities','liability'),('Loans & Advances (Asset)','Current Assets','asset'),
    ('Provisions','Current Liabilities','liability'),('Reserves & Surplus','Capital Account','liability'),('Secured Loans','Loans (Liability)','liability'),
    ('Stock-in-hand','Current Assets','asset'),('Sundry Creditors','Current Liabilities','liability'),('Sundry Debtors','Current Assets','asset'),
    ('Unsecured Loans','Loans (Liability)','liability')) as s(n,p,nat)
  on conflict (tenant_id, name) do update set parent_id = excluded.parent_id, is_default = true;
end $$;
revoke all on function seed_default_groups(uuid) from public, anon, authenticated;

select seed_default_groups(id) from tenants;   -- existing businesses

-- -------------------------------------------------------------------------
-- FROM: groups2.sql
-- -------------------------------------------------------------------------
-- Tally group options (alias, sub-ledger, nett balances, calculation). Run after groups.sql
alter table account_groups add column if not exists alias text;
alter table account_groups add column if not exists subledger boolean not null default false;
alter table account_groups add column if not exists nett_balances boolean not null default false;
alter table account_groups add column if not exists used_for_calc boolean not null default false;
alter table account_groups add column if not exists alloc_method text not null default 'Not Applicable'
  check (alloc_method in ('Not Applicable','Appropriate by Qty','Appropriate by Value'));

-- -------------------------------------------------------------------------
-- FROM: ledgers2.sql
-- -------------------------------------------------------------------------
-- Ledger Creation screen fields. Run after accounting4.sql
alter table ledgers add column if not exists alias text;
alter table ledgers add column if not exists pan text;
alter table ledgers add column if not exists reg_type text not null default 'Regular' check (reg_type in ('Regular','Composite','Consumer','Unknown'));
alter table ledgers add column if not exists address text;
alter table ledgers add column if not exists street text;
alter table ledgers add column if not exists city text;
alter table ledgers add column if not exists pincode text;
alter table ledgers add column if not exists state text;
alter table ledgers add column if not exists country text default 'India';
alter table ledgers add column if not exists mobile text;
alter table ledgers add column if not exists email text;
alter table ledgers add column if not exists credit_days int check (credit_days is null or credit_days >= 0);
-- Opening balances: cash uses the existing opening / opening_type columns; gold and silver are in grams
alter table ledgers add column if not exists open_gold numeric not null default 0 check (open_gold >= 0);
alter table ledgers add column if not exists open_gold_type text not null default 'Dr' check (open_gold_type in ('Dr','Cr'));
alter table ledgers add column if not exists open_silver numeric not null default 0 check (open_silver >= 0);
alter table ledgers add column if not exists open_silver_type text not null default 'Dr' check (open_silver_type in ('Dr','Cr'));
-- Bank details (as in Tally)
alter table ledgers add column if not exists bank_holder text;
alter table ledgers add column if not exists bank_acno text;
alter table ledgers add column if not exists bank_ifsc text;

-- -------------------------------------------------------------------------
-- FROM: capital.sql
-- -------------------------------------------------------------------------
-- Double-entry opening balances + default Capital ledger.
-- Run AFTER groups.sql and ledgers2.sql.
-- Signs below: Dr = +, Cr = -.   Units: cash (Rs), gold fine (g), silver fine (g).

alter table ledgers add column if not exists sys_role text check (sys_role in ('capital','cash','gold','silver','pl'));
create unique index if not exists ledgers_one_role on ledgers (tenant_id, sys_role) where sys_role is not null;

-- Add a signed amount to one system ledger's opening (cash / gold / silver)
create function shift_opening(tid uuid, r text, dc numeric, dg numeric, ds numeric) returns void language plpgsql as $$
declare x ledgers%rowtype; nc numeric; ng numeric; ns numeric;
begin
  select * into x from ledgers where tenant_id = tid and sys_role = r for update;
  if not found then raise exception 'System ledger "%" is missing. Run capital.sql again.', r; end if;
  nc := (case when x.opening_type = 'Cr' then -x.opening else x.opening end) + dc;
  ng := (case when x.open_gold_type = 'Cr' then -x.open_gold else x.open_gold end) + dg;
  ns := (case when x.open_silver_type = 'Cr' then -x.open_silver else x.open_silver end) + ds;
  update ledgers set opening = abs(nc), opening_type = case when nc < 0 then 'Cr' else 'Dr' end,
    open_gold = abs(ng), open_gold_type = case when ng < 0 then 'Cr' else 'Dr' end,
    open_silver = abs(ns), open_silver_type = case when ns < 0 then 'Cr' else 'Dr' end where id = x.id;
end $$;

-- Default system ledgers: Capital (under Capital Account), plus roles for Cash / Gold Account / Silver Account / P&L
create function seed_capital(tid uuid) returns void language plpgsql security definer set search_path = public as $$
declare cg uuid;
begin
  select id into cg from account_groups where tenant_id = tid and name = 'Capital Account';
  if cg is null then raise exception 'Capital Account group is missing. Run groups.sql first.'; end if;
  insert into ledgers(tenant_id, name, group_id, sys_role) values (tid, 'Capital', cg, 'capital')
    on conflict (tenant_id, name) do update set group_id = cg, sys_role = 'capital' where ledgers.sys_role is null;
  update ledgers set sys_role = 'cash'   where tenant_id = tid and name = 'Cash' and sys_role is null;
  update ledgers set sys_role = 'gold'   where tenant_id = tid and metal = 'gold' and sys_role is null;
  update ledgers set sys_role = 'silver' where tenant_id = tid and metal = 'silver' and sys_role is null;
  update ledgers set sys_role = 'pl'     where tenant_id = tid and name = 'Profit & Loss A/c' and sys_role is null;
end $$;
revoke all on function seed_capital(uuid) from public, anon, authenticated;

-- System ledgers cannot be renamed, moved or deleted
create function protect_system_ledger() returns trigger language plpgsql as $$
begin
  if old.sys_role is not null then
    if tg_op = 'DELETE' then
      if exists (select 1 from tenants where id = old.tenant_id) then raise exception 'System ledgers cannot be renamed, moved or deleted'; end if;
      return old;
    end if;
    if new.name <> old.name or new.group_id <> old.group_id or new.sys_role is distinct from old.sys_role then
      raise exception 'System ledgers cannot be renamed, moved or deleted';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_protect_system_ledger before update or delete on ledgers for each row execute function protect_system_ledger();

-- Opening balance changed: post the opposite side automatically
--   party / other ledger  -> Capital takes the other side (all 3 columns)
--   Capital itself        -> Cash book, Gold Account and Silver Account take the other side
create function opening_after_save() returns trigger language plpgsql as $$
declare oc numeric := 0; og numeric := 0; os numeric := 0; nc numeric; ng numeric; ns numeric;
begin
  if pg_trigger_depth() > 1 or coalesce(current_setting('app.skip_opening', true), '') = '1' then return null; end if;
  if tg_op = 'UPDATE' then
    oc := case when old.opening_type = 'Cr' then -old.opening else old.opening end;
    og := case when old.open_gold_type = 'Cr' then -old.open_gold else old.open_gold end;
    os := case when old.open_silver_type = 'Cr' then -old.open_silver else old.open_silver end;
  end if;
  nc := case when new.opening_type = 'Cr' then -new.opening else new.opening end;
  ng := case when new.open_gold_type = 'Cr' then -new.open_gold else new.open_gold end;
  ns := case when new.open_silver_type = 'Cr' then -new.open_silver else new.open_silver end;
  if nc = oc and ng = og and ns = os then return null; end if;
  if new.sys_role = 'capital' then
    perform shift_opening(new.tenant_id, 'cash',   -(nc - oc), 0, 0);
    perform shift_opening(new.tenant_id, 'gold',   0, -(ng - og), 0);
    perform shift_opening(new.tenant_id, 'silver', 0, 0, -(ns - os));
  else
    perform shift_opening(new.tenant_id, 'capital', -(nc - oc), -(ng - og), -(ns - os));
  end if;
  return null;
end $$;
create trigger trg_opening_after_save after insert or update of opening, opening_type, open_gold, open_gold_type, open_silver, open_silver_type
  on ledgers for each row execute function opening_after_save();

-- Deleting a ledger removes its opening, so Capital's offset is taken back
create function opening_before_delete() returns trigger language plpgsql as $$
declare oc numeric; og numeric; os numeric;
begin
  if pg_trigger_depth() > 1 or coalesce(current_setting('app.skip_opening', true), '') = '1' then return old; end if;
  if old.sys_role is not null or not exists (select 1 from tenants where id = old.tenant_id) then return old; end if;
  oc := case when old.opening_type = 'Cr' then -old.opening else old.opening end;
  og := case when old.open_gold_type = 'Cr' then -old.open_gold else old.open_gold end;
  os := case when old.open_silver_type = 'Cr' then -old.open_silver else old.open_silver end;
  if oc <> 0 or og <> 0 or os <> 0 then perform shift_opening(old.tenant_id, 'capital', oc, og, os); end if;
  return old;
end $$;
create trigger trg_opening_before_delete before delete on ledgers for each row execute function opening_before_delete();

-- One-off repair for existing data: set Capital so that every column nets to zero
create function rebalance_openings(tid uuid) returns void language plpgsql as $$
declare sc numeric; sg numeric; ss numeric;
begin
  perform set_config('app.skip_opening', '1', true);
  select coalesce(sum(case when opening_type = 'Cr' then -opening else opening end), 0),
         coalesce(sum(case when open_gold_type = 'Cr' then -open_gold else open_gold end), 0),
         coalesce(sum(case when open_silver_type = 'Cr' then -open_silver else open_silver end), 0)
    into sc, sg, ss from ledgers where tenant_id = tid and sys_role is distinct from 'capital';
  update ledgers set opening = abs(sc), opening_type = case when sc > 0 then 'Cr' else 'Dr' end,
    open_gold = abs(sg), open_gold_type = case when sg > 0 then 'Cr' else 'Dr' end,
    open_silver = abs(ss), open_silver_type = case when ss > 0 then 'Cr' else 'Dr' end
  where tenant_id = tid and sys_role = 'capital';
  perform set_config('app.skip_opening', '0', true);
end $$;
revoke all on function rebalance_openings(uuid) from public, anon, authenticated;

-- Trial balance with 3 columns: amount, gold fine, silver fine (opening + movements)
drop function if exists trial_balance(date);
create function trial_balance(upto date default null)
returns table(ledger_id uuid, name text, grp text, dr numeric, cr numeric, g_dr numeric, g_cr numeric, s_dr numeric, s_cr numeric)
language sql stable as $$
  select l.id, l.name, g.name,
    (case when l.opening_type = 'Dr' then l.opening else 0 end) + coalesce(sum(vl.dr), 0),
    (case when l.opening_type = 'Cr' then l.opening else 0 end) + coalesce(sum(vl.cr), 0),
    (case when l.open_gold_type = 'Dr' then l.open_gold else 0 end) + coalesce(sum(case when vl.metal = 'gold' and vl.dr > 0 then vl.fine_wt end), 0),
    (case when l.open_gold_type = 'Cr' then l.open_gold else 0 end) + coalesce(sum(case when vl.metal = 'gold' and vl.cr > 0 then vl.fine_wt end), 0),
    (case when l.open_silver_type = 'Dr' then l.open_silver else 0 end) + coalesce(sum(case when vl.metal = 'silver' and vl.dr > 0 then vl.fine_wt end), 0),
    (case when l.open_silver_type = 'Cr' then l.open_silver else 0 end) + coalesce(sum(case when vl.metal = 'silver' and vl.cr > 0 then vl.fine_wt end), 0)
  from ledgers l join account_groups g on g.id = l.group_id
  left join (select x.* from voucher_lines x join vouchers v on v.id = x.voucher_id where upto is null or v.vdate <= upto) vl on vl.ledger_id = l.id
  group by l.id, l.name, g.name, l.opening, l.opening_type, l.open_gold, l.open_gold_type, l.open_silver, l.open_silver_type
  order by g.name, l.name
$$;

select seed_capital(id) from tenants;
select rebalance_openings(id) from tenants;

-- -------------------------------------------------------------------------
-- FROM: drafts_audit.sql
-- -------------------------------------------------------------------------
-- Draft vouchers + owner approval + a visible, permanent audit trail.
-- This is the transparent alternative: nothing is hidden from the books and nothing
-- that was ever posted can be removed without leaving a record of who removed it and why.
-- Run after capital.sql.

alter table vouchers add column if not exists status text not null default 'posted' check (status in ('draft','posted','rejected'));
alter table vouchers add column if not exists created_by uuid references auth.users(id);
alter table vouchers alter column vno drop not null;
alter table vouchers alter column fy drop not null;
alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('owner','manager','salesman','accountant','karigar','operator'));

create or replace function can_post_directly() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner','manager') from profiles where id = auth.uid()), false) $$;
create or replace function my_name() returns text language sql stable security definer set search_path = public as $$
  select name from profiles where id = auth.uid() $$;

create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  actor uuid references auth.users(id), actor_name text,
  action text not null,                          -- created_draft | approved | rejected | deleted | self_deleted
  vtype text, vno int, fy text, voucher_id uuid,
  details jsonb, at timestamptz not null default now()
);
alter table audit_log enable row level security;
create policy "owner read audit" on audit_log for select using (tenant_id = my_tenant() and can_post_directly());
create policy "tenant insert audit" on audit_log for insert with check (tenant_id = my_tenant());

-- Create a voucher as a draft: no voucher number yet, excluded from every report until approved
create function create_voucher_draft(p jsonb) returns uuid language plpgsql as $$
declare vid uuid; l jsonb; tid uuid := my_tenant(); td numeric; tc numeric;
begin
  select coalesce(sum((x->>'dr')::numeric),0), coalesce(sum((x->>'cr')::numeric),0) into td, tc from jsonb_array_elements(p->'lines') x;
  if td <> tc or td = 0 then raise exception 'Debit and credit must be equal and not zero'; end if;
  insert into vouchers(tenant_id,vtype,vdate,narration,status,created_by) values (tid,p->>'vtype',(p->>'vdate')::date,p->>'narration','draft',auth.uid()) returning id into vid;
  for l in select * from jsonb_array_elements(p->'lines') loop
    insert into voucher_lines(tenant_id,voucher_id,ledger_id,dr,cr,metal,gross_wt,purity,fine_wt,rate)
    values (tid,vid,(l->>'ledger_id')::uuid,(l->>'dr')::numeric,(l->>'cr')::numeric,l->>'metal',(l->>'gross_wt')::numeric,(l->>'purity')::numeric,(l->>'fine_wt')::numeric,(l->>'rate')::numeric);
  end loop;
  insert into audit_log(tenant_id,actor,actor_name,action,vtype,voucher_id,details) values (tid,auth.uid(),my_name(),'created_draft',p->>'vtype',vid,jsonb_build_object('narration',p->>'narration'));
  return vid;
end $$;

-- Owner/manager only: give it a real voucher number and post it for real
create function approve_voucher(id uuid) returns int language plpgsql as $$
declare tid uuid := my_tenant(); v vouchers%rowtype; f text; n int;
begin
  if not can_post_directly() then raise exception 'Only an owner or manager can approve a voucher'; end if;
  select * into v from vouchers where vouchers.id = approve_voucher.id and tenant_id = tid and status = 'draft';
  if not found then raise exception 'Draft voucher not found'; end if;
  f := fy_of(v.vdate);
  perform pg_advisory_xact_lock(hashtext(tid::text || v.vtype || f));
  select coalesce(max(vno),0)+1 into n from vouchers where tenant_id = tid and vtype = v.vtype and fy = f and status = 'posted';
  update vouchers set status = 'posted', vno = n, fy = f where vouchers.id = v.id;
  insert into audit_log(tenant_id,actor,actor_name,action,vtype,vno,fy,voucher_id) values (tid,auth.uid(),my_name(),'approved',v.vtype,n,f,v.id);
  return n;
end $$;

create function reject_voucher(id uuid, reason text default null) returns void language plpgsql as $$
declare tid uuid := my_tenant(); v vouchers%rowtype;
begin
  if not can_post_directly() then raise exception 'Only an owner or manager can reject a voucher'; end if;
  select * into v from vouchers where vouchers.id = reject_voucher.id and tenant_id = tid and status = 'draft';
  if not found then raise exception 'Draft voucher not found'; end if;
  insert into audit_log(tenant_id,actor,actor_name,action,vtype,voucher_id,details) values (tid,auth.uid(),my_name(),'rejected',v.vtype,v.id,jsonb_build_object('reason',reason));
  update vouchers set status = 'rejected' where vouchers.id = v.id;
end $$;

-- The person who created a draft/rejected voucher can remove it themselves (no audit needed: it was never posted)
create function delete_own_draft(id uuid) returns void language plpgsql as $$
declare tid uuid := my_tenant();
begin
  delete from vouchers where vouchers.id = delete_own_draft.id and tenant_id = tid and status in ('draft','rejected') and created_by = auth.uid();
  if not found then raise exception 'Not found, or it is not your own draft'; end if;
end $$;

-- Deleting a POSTED voucher: owner/manager only, and it is logged, with its lines, before it goes
create function delete_voucher_logged(id uuid) returns void language plpgsql as $$
declare tid uuid := my_tenant(); v vouchers%rowtype; ls jsonb;
begin
  if not can_post_directly() then raise exception 'Only an owner or manager can delete a posted voucher'; end if;
  select * into v from vouchers where vouchers.id = delete_voucher_logged.id and tenant_id = tid;
  if not found then raise exception 'Voucher not found'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('ledger_id',ledger_id,'dr',dr,'cr',cr)),'[]') into ls from voucher_lines where voucher_id = v.id;
  insert into audit_log(tenant_id,actor,actor_name,action,vtype,vno,fy,voucher_id,details) values (tid,auth.uid(),my_name(),'deleted',v.vtype,v.vno,v.fy,v.id,jsonb_build_object('narration',v.narration,'vdate',v.vdate,'lines',ls));
  delete from vouchers where vouchers.id = v.id;
end $$;

-- Every report must read only posted vouchers
create or replace function trial_balance(upto date default null)
returns table(ledger_id uuid, name text, grp text, dr numeric, cr numeric, g_dr numeric, g_cr numeric, s_dr numeric, s_cr numeric)
language sql stable as $$
  select l.id, l.name, g.name,
    (case when l.opening_type = 'Dr' then l.opening else 0 end) + coalesce(sum(vl.dr), 0),
    (case when l.opening_type = 'Cr' then l.opening else 0 end) + coalesce(sum(vl.cr), 0),
    (case when l.open_gold_type = 'Dr' then l.open_gold else 0 end) + coalesce(sum(case when vl.metal = 'gold' and vl.dr > 0 then vl.fine_wt end), 0),
    (case when l.open_gold_type = 'Cr' then l.open_gold else 0 end) + coalesce(sum(case when vl.metal = 'gold' and vl.cr > 0 then vl.fine_wt end), 0),
    (case when l.open_silver_type = 'Dr' then l.open_silver else 0 end) + coalesce(sum(case when vl.metal = 'silver' and vl.dr > 0 then vl.fine_wt end), 0),
    (case when l.open_silver_type = 'Cr' then l.open_silver else 0 end) + coalesce(sum(case when vl.metal = 'silver' and vl.cr > 0 then vl.fine_wt end), 0)
  from ledgers l join account_groups g on g.id = l.group_id
  left join (select x.* from voucher_lines x join vouchers v on v.id = x.voucher_id where v.status = 'posted' and (upto is null or v.vdate <= upto)) vl on vl.ledger_id = l.id
  group by l.id, l.name, g.name, l.opening, l.opening_type, l.open_gold, l.open_gold_type, l.open_silver, l.open_silver_type
  order by g.name, l.name
$$;

-- -------------------------------------------------------------------------
-- FROM: mobile_unique.sql
-- -------------------------------------------------------------------------
-- One mobile number per business (lets a customer log in with it). Run once.
-- If this fails with a duplicate-key error, find and fix the clash first, e.g.:
--   select mobile, array_agg(name) from ledgers where tenant_id = '<id>' group by mobile having count(*) > 1;
alter table ledgers add column if not exists customer_login_enabled boolean not null default true;
create unique index if not exists ledgers_tenant_mobile_unique on ledgers (tenant_id, mobile) where mobile is not null and mobile <> '';

-- -------------------------------------------------------------------------
-- FROM: jewellery.sql
-- -------------------------------------------------------------------------
-- Jewellery setup, part 1: categories + tags. Run after schema.sql
create table item_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  name text not null, unique (tenant_id, name)
);
create table tags (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  tag_no text not null, category_id uuid references item_categories(id), description text,
  metal text not null check (metal in ('gold','silver','other')),
  gross_wt numeric not null check (gross_wt > 0), stone_wt numeric not null default 0 check (stone_wt >= 0),
  net_wt numeric generated always as (gross_wt - stone_wt) stored,
  purity numeric, huid text,
  making_type text not null default 'per_gram' check (making_type in ('per_gram','fixed','percent')),
  making_value numeric not null default 0, stone_value numeric not null default 0,
  status text not null default 'in_stock' check (status in ('in_stock','sold','with_karigar')),
  store text not null default 'Main', created_at timestamptz default now(),
  unique (tenant_id, tag_no), check (stone_wt <= gross_wt)
);
create index on tags (tenant_id, status);
do $$ declare x text; begin
  foreach x in array array['item_categories','tags'] loop
    execute format('alter table %I enable row level security', x);
    execute format('create policy "tenant isolation" on %I for all using (tenant_id = my_tenant()) with check (tenant_id = my_tenant())', x);
  end loop; end $$;

-- Creates qty identical tags (max 100) with numbers G00001 / S00001 / O00001
create function create_tags(p jsonb) returns jsonb language plpgsql as $$
declare tid uuid := my_tenant(); pre text; n int; i int; r record; out jsonb := '[]';
        q int := least(greatest(coalesce((p->>'qty')::int,1),1),100);
begin
  pre := case p->>'metal' when 'gold' then 'G' when 'silver' then 'S' else 'O' end;
  perform pg_advisory_xact_lock(hashtext(tid::text || pre));
  select coalesce(max(substring(tag_no from 2)::int),0) into n from tags where tenant_id = tid and left(tag_no,1) = pre;
  for i in 1..q loop
    n := n + 1;
    insert into tags(tenant_id,tag_no,category_id,description,metal,gross_wt,stone_wt,purity,huid,making_type,making_value,stone_value,store)
    values (tid, pre || lpad(n::text,5,'0'), nullif(p->>'category_id','')::uuid, p->>'description', p->>'metal',
      (p->>'gross_wt')::numeric, coalesce(nullif(p->>'stone_wt','')::numeric,0), nullif(p->>'purity','')::numeric,
      case when q = 1 then nullif(p->>'huid','') end, coalesce(p->>'making_type','per_gram'),
      coalesce(nullif(p->>'making_value','')::numeric,0), coalesce(nullif(p->>'stone_value','')::numeric,0), coalesce(nullif(p->>'store',''),'Main'))
    returning id, tag_no into r;
    out := out || jsonb_build_object('id', r.id, 'tag_no', r.tag_no);
  end loop;
  return out;
end $$;

create function seed_jewellery(tid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into item_categories(tenant_id,name) select tid, x from unnest(array['Ring','Chain','Necklace','Bangle','Earring','Pendant','Bracelet','Coin','Other']) x on conflict do nothing;
end $$;
revoke all on function seed_jewellery(uuid) from public, anon, authenticated;
-- Existing jewellery businesses: select seed_jewellery(id) from tenants where setup_type = 'jewellery';

-- -------------------------------------------------------------------------
-- FROM: karigar.sql
-- -------------------------------------------------------------------------
-- Karigar management. Run after jewellery.sql
create table karigars (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  name text not null, mobile text, address text,
  wastage_pct numeric not null default 0, labour_type text not null default 'per_gram' check (labour_type in ('per_gram','fixed')),
  labour_rate numeric not null default 0, unique (tenant_id, name)
);
create table karigar_txns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  karigar_id uuid not null references karigars(id) on delete cascade,
  txn_date date not null, kind text not null check (kind in ('issue','receive','return','payment')),
  metal text check (metal in ('gold','silver')),
  gross_wt numeric, purity numeric, fine_wt numeric not null default 0,
  wastage_pct numeric not null default 0, wastage_fine numeric not null default 0,
  labour_amount numeric not null default 0, cash_amount numeric not null default 0,
  note text, created_at timestamptz default now()
);
create index on karigar_txns (karigar_id);
alter table tags add column if not exists karigar_txn_id uuid references karigar_txns(id) on delete set null;
do $$ declare x text; begin
  foreach x in array array['karigars','karigar_txns'] loop
    execute format('alter table %I enable row level security', x);
    execute format('create policy "tenant isolation" on %I for all using (tenant_id = my_tenant()) with check (tenant_id = my_tenant())', x);
  end loop; end $$;

create function next_tag_no(tid uuid, pre text) returns text language sql as $$
  select pre || lpad((coalesce(max(substring(tag_no from 2)::int),0)+1)::text, 5, '0') from tags where tenant_id = tid and left(tag_no,1) = pre $$;

-- Receive finished goods: creates tags (in stock) and one ledger entry. Karigar's fine balance drops by finished fine + allowed wastage.
create function karigar_receive(p jsonb) returns jsonb language plpgsql as $$
declare tid uuid := my_tenant(); pre text := case p->>'metal' when 'gold' then 'G' else 'S' end;
  it jsonb; txn uuid; tg uuid; net numeric := 0; fine numeric := 0; w numeric; ids jsonb := '[]';
  g numeric; s numeric; pu numeric; wp numeric := coalesce(nullif(p->>'wastage_pct','')::numeric,0);
begin
  perform pg_advisory_xact_lock(hashtext(tid::text || pre));
  for it in select * from jsonb_array_elements(p->'items') loop
    g := (it->>'gross_wt')::numeric; s := coalesce(nullif(it->>'stone_wt','')::numeric,0); pu := coalesce(nullif(it->>'purity','')::numeric,0);
    net := net + (g - s); fine := fine + (g - s) * pu / 100;
  end loop;
  if net <= 0 then raise exception 'Add at least one finished item'; end if;
  w := round(fine * wp / 100, 3);
  insert into karigar_txns(tenant_id,karigar_id,txn_date,kind,metal,gross_wt,purity,fine_wt,wastage_pct,wastage_fine,labour_amount,note)
  values (tid,(p->>'karigar_id')::uuid,(p->>'txn_date')::date,'receive',p->>'metal',round(net,3),round(fine/net*100,3),round(fine,3),wp,w,
    coalesce(nullif(p->>'labour_amount','')::numeric,0),p->>'note') returning id into txn;
  for it in select * from jsonb_array_elements(p->'items') loop
    insert into tags(tenant_id,tag_no,category_id,description,metal,gross_wt,stone_wt,purity,huid,making_type,making_value,stone_value,karigar_txn_id)
    values (tid, next_tag_no(tid,pre), nullif(it->>'category_id','')::uuid, it->>'description', p->>'metal', (it->>'gross_wt')::numeric,
      coalesce(nullif(it->>'stone_wt','')::numeric,0), nullif(it->>'purity','')::numeric, nullif(it->>'huid',''),
      coalesce(it->>'making_type','per_gram'), coalesce(nullif(it->>'making_value','')::numeric,0), coalesce(nullif(it->>'stone_value','')::numeric,0), txn)
    returning id into tg;
    ids := ids || to_jsonb(tg);
  end loop;
  return jsonb_build_object('txn', txn, 'tags', ids);
end $$;

-- -------------------------------------------------------------------------
-- FROM: girvi.sql
-- -------------------------------------------------------------------------
-- Girvi & Loan setup. Run after schema.sql
create table loans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  loan_no int not null, customer_name text not null, mobile text, address text,
  loan_date date not null, principal numeric not null check (principal > 0),
  rate_pct numeric not null check (rate_pct >= 0),            -- per month
  interest_type text not null default 'simple' check (interest_type in ('simple','compound')),
  tenure_months int not null default 12,
  status text not null default 'active' check (status in ('active','released','auctioned')),
  released_on date, notes text, created_at timestamptz default now(),
  unique (tenant_id, loan_no)
);
create table loan_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  loan_id uuid not null references loans(id) on delete cascade,
  description text not null, metal text not null default 'gold' check (metal in ('gold','silver','other')),
  gross_wt numeric, net_wt numeric, purity numeric, est_value numeric
);
create table loan_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  loan_id uuid not null references loans(id) on delete cascade,
  pay_date date not null, kind text not null check (kind in ('interest','principal')),
  amount numeric not null check (amount > 0), note text
);
create index on loan_payments (loan_id);
create index on loan_items (loan_id);
do $$ declare x text; begin
  foreach x in array array['loans','loan_items','loan_payments'] loop
    execute format('alter table %I enable row level security', x);
    execute format('create policy "tenant isolation" on %I for all using (tenant_id = my_tenant()) with check (tenant_id = my_tenant())', x);
  end loop; end $$;

create function create_loan(p jsonb) returns uuid language plpgsql as $$
declare tid uuid := my_tenant(); n int; lid uuid; it jsonb;
begin
  select coalesce(max(loan_no),0)+1 into n from loans where tenant_id = tid;
  insert into loans(tenant_id,loan_no,customer_name,mobile,address,loan_date,principal,rate_pct,interest_type,tenure_months,notes)
  values (tid,n,p->>'customer_name',p->>'mobile',p->>'address',(p->>'loan_date')::date,(p->>'principal')::numeric,
    (p->>'rate_pct')::numeric,p->>'interest_type',coalesce((p->>'tenure_months')::int,12),p->>'notes') returning id into lid;
  for it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    insert into loan_items(tenant_id,loan_id,description,metal,gross_wt,net_wt,purity,est_value)
    values (tid,lid,it->>'description',coalesce(it->>'metal','gold'),nullif(it->>'gross_wt','')::numeric,nullif(it->>'net_wt','')::numeric,
      nullif(it->>'purity','')::numeric,nullif(it->>'est_value','')::numeric);
  end loop;
  return lid;
end $$;

-- -------------------------------------------------------------------------
-- FROM: girvi_voucher.sql
-- -------------------------------------------------------------------------
-- Loan Given / Received voucher screen, matching the old desktop layout.
-- Run after girvi.sql (and karigar.sql if you run that too, order doesn't matter between them).

alter table loans drop constraint if exists loans_status_check;
alter table loans add constraint loans_status_check check (status in ('active','released','auctioned','pending'));
alter table loans add column if not exists vch_no text;
alter table loans add column if not exists city text;
alter table loans add column if not exists isd_date date;
alter table loans add column if not exists notify_date date;

alter table loan_items add column if not exists qty int not null default 1 check (qty > 0);
alter table loan_items add column if not exists less_wt numeric not null default 0 check (less_wt >= 0);
alter table loan_items add column if not exists rate numeric;          -- metal rate used for this item's valuation
alter table loan_items add column if not exists valuation numeric;     -- fine wt x rate, stored at entry time

create or replace function create_loan(p jsonb) returns uuid language plpgsql as $$
declare tid uuid := my_tenant(); n int; lid uuid; it jsonb; vch text;
begin
  select coalesce(max(loan_no),0)+1 into n from loans where tenant_id = tid;
  vch := coalesce(nullif(p->>'vch_no',''), (case when p->>'kind' = 'received' then 'LR' else 'LG' end) || n::text);
  insert into loans(tenant_id,loan_no,vch_no,customer_name,mobile,address,city,loan_date,isd_date,notify_date,
    principal,rate_pct,interest_type,tenure_months,notes,status)
  values (tid,n,vch,p->>'customer_name',p->>'mobile',p->>'address',p->>'city',(p->>'loan_date')::date,
    coalesce(nullif(p->>'isd_date','')::date,(p->>'loan_date')::date), nullif(p->>'notify_date','')::date,
    (p->>'principal')::numeric,(p->>'rate_pct')::numeric,p->>'interest_type',coalesce((p->>'tenure_months')::int,12),
    p->>'notes', coalesce(nullif(p->>'status',''),'active')) returning id into lid;
  for it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    insert into loan_items(tenant_id,loan_id,description,metal,gross_wt,net_wt,purity,est_value,qty,less_wt,rate,valuation)
    values (tid,lid,it->>'description',coalesce(it->>'metal','gold'),nullif(it->>'gross_wt','')::numeric,nullif(it->>'net_wt','')::numeric,
      nullif(it->>'purity','')::numeric,nullif(it->>'est_value','')::numeric,coalesce((it->>'qty')::int,1),
      coalesce(nullif(it->>'less_wt','')::numeric,0), nullif(it->>'rate','')::numeric, nullif(it->>'valuation','')::numeric);
  end loop;
  return lid;
end $$;

-- -------------------------------------------------------------------------
-- FROM: customer_portal.sql
-- -------------------------------------------------------------------------
-- Customer self-service: see their own ledger & bills, browse stock, place orders, chat with the owner.
-- Run after mobile_unique.sql and jewellery.sql (for the tags table) and drafts_audit.sql (for can_post_directly).

alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('owner','manager','salesman','accountant','karigar','operator','customer'));
alter table profiles add column if not exists ledger_id uuid references ledgers(id);
alter table tags add column if not exists image_url text;

create or replace function is_customer() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'customer' from profiles where id = auth.uid()), false) $$;
create or replace function my_ledger_id() returns uuid language sql stable security definer set search_path = public as $$
  select ledger_id from profiles where id = auth.uid() $$;

-- A customer may look at stock, but never add/change/remove it
drop policy if exists "tenant isolation" on tags;
create policy "tags select" on tags for select using (tenant_id = my_tenant());
create policy "tags write" on tags for insert with check (tenant_id = my_tenant() and not is_customer());
create policy "tags update" on tags for update using (tenant_id = my_tenant() and not is_customer()) with check (tenant_id = my_tenant() and not is_customer());
create policy "tags delete" on tags for delete using (tenant_id = my_tenant() and not is_customer());

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  customer_id uuid not null references auth.users(id),
  ledger_id uuid references ledgers(id),
  status text not null default 'placed' check (status in ('placed','confirmed','cancelled','fulfilled')),
  note text, created_at timestamptz not null default now()
);
create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  tag_id uuid references tags(id), description text, qty int not null default 1
);
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  customer_id uuid not null references auth.users(id),            -- which customer's thread this belongs to
  sender uuid not null references auth.users(id), sender_role text not null check (sender_role in ('customer','staff')),
  body text not null, created_at timestamptz not null default now()
);
do $$ declare x text; begin
  foreach x in array array['orders','order_items','messages'] loop
    execute format('alter table %I enable row level security', x);
  end loop; end $$;
create policy "staff all orders" on orders for all using (tenant_id = my_tenant() and not is_customer()) with check (tenant_id = my_tenant() and not is_customer());
create policy "own orders" on orders for all using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy "staff all order_items" on order_items for all using (tenant_id = my_tenant() and not is_customer()) with check (tenant_id = my_tenant());
create policy "own order_items" on order_items for all using (order_id in (select id from orders where customer_id = auth.uid()));
create policy "staff all messages" on messages for all using (tenant_id = my_tenant() and not is_customer()) with check (tenant_id = my_tenant());
create policy "own messages" on messages for all using (customer_id = auth.uid()) with check (customer_id = auth.uid());

-- A customer sees only their own ledger's statement, never anyone else's
create function my_ledger_statement()
returns table(vdate date, vtype text, vno int, narration text, dr numeric, cr numeric)
language sql stable security definer set search_path = public as $$
  select v.vdate, v.vtype, v.vno, v.narration, vl.dr, vl.cr
  from voucher_lines vl join vouchers v on v.id = vl.voucher_id
  where vl.ledger_id = my_ledger_id() and v.status = 'posted'
  order by v.vdate, v.vno
$$;

create function place_order(items jsonb, note text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare oid uuid; it jsonb;
begin
  if is_customer() is not true then raise exception 'Only a customer account can place an order'; end if;
  insert into orders(tenant_id,customer_id,ledger_id,note) values (my_tenant(),auth.uid(),my_ledger_id(),note) returning id into oid;
  for it in select * from jsonb_array_elements(coalesce(items,'[]'::jsonb)) loop
    insert into order_items(tenant_id,order_id,tag_id,description,qty) values (my_tenant(),oid,nullif(it->>'tag_id','')::uuid,it->>'description',coalesce((it->>'qty')::int,1));
  end loop;
  return oid;
end $$;

create function send_message(body text) returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid; cid uuid;
begin
  cid := case when is_customer() then auth.uid() else null end;      -- staff must say whose thread via send_staff_message
  if cid is null then raise exception 'Use send_staff_message to reply as staff'; end if;
  insert into messages(tenant_id,customer_id,sender,sender_role,body) values (my_tenant(),cid,auth.uid(),'customer',body) returning id into mid;
  return mid;
end $$;

create function send_staff_message(to_customer uuid, body text) returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if is_customer() then raise exception 'Customers use send_message'; end if;
  insert into messages(tenant_id,customer_id,sender,sender_role,body) values (my_tenant(),to_customer,auth.uid(),'staff',body) returning id into mid;
  return mid;
end $$;

-- -------------------------------------------------------------------------
-- FROM: chat_notify.sql
-- -------------------------------------------------------------------------
-- Unread badges for chat. Run after customer_portal.sql.
alter table messages add column if not exists read_by_staff boolean not null default false;
alter table messages add column if not exists read_by_customer boolean not null default false;

create or replace function send_message(body text) returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid; cid uuid;
begin
  cid := case when is_customer() then auth.uid() else null end;
  if cid is null then raise exception 'Use send_staff_message to reply as staff'; end if;
  insert into messages(tenant_id,customer_id,sender,sender_role,body,read_by_customer,read_by_staff) values (my_tenant(),cid,auth.uid(),'customer',body,true,false) returning id into mid;
  return mid;
end $$;

create or replace function send_staff_message(to_customer uuid, body text) returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if is_customer() then raise exception 'Customers use send_message'; end if;
  insert into messages(tenant_id,customer_id,sender,sender_role,body,read_by_staff,read_by_customer) values (my_tenant(),to_customer,auth.uid(),'staff',body,true,false) returning id into mid;
  return mid;
end $$;

create function mark_thread_read_by_staff(cust uuid) returns void language sql security definer set search_path = public as $$
  update messages set read_by_staff = true where tenant_id = my_tenant() and customer_id = cust and sender_role = 'customer' and read_by_staff = false $$;
create function mark_thread_read_by_customer() returns void language sql security definer set search_path = public as $$
  update messages set read_by_customer = true where customer_id = auth.uid() and sender_role = 'staff' and read_by_customer = false $$;

create function unread_counts_staff() returns table(customer_id uuid, unread int) language sql stable security definer set search_path = public as $$
  select customer_id, count(*)::int from messages where tenant_id = my_tenant() and sender_role = 'customer' and read_by_staff = false group by customer_id $$;
create function unread_count_customer() returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from messages where customer_id = auth.uid() and sender_role = 'staff' and read_by_customer = false $$;

-- -------------------------------------------------------------------------
-- FROM: company_welcome.sql
-- -------------------------------------------------------------------------
alter table company_profile add column if not exists welcome_image_url text;
insert into storage.buckets (id, name, public) values ('public-assets','public-assets', true) on conflict (id) do nothing;

-- -------------------------------------------------------------------------
-- FROM: whatsapp.sql
-- -------------------------------------------------------------------------
-- WhatsApp API settings (your own server), one row per business. Run once.
create table if not exists whatsapp_settings (
  tenant_id uuid primary key references tenants(id) on delete cascade,
  enabled boolean not null default false,
  api_url text, instance_id text,
  token text,                                   -- stored encrypted by the server, never sent to the browser
  country_code text not null default '91',
  updated_at timestamptz not null default now()
);
alter table whatsapp_settings drop column if exists provider;   -- older versions had a provider choice
alter table whatsapp_settings enable row level security;         -- no policies: only the server (service role) can read or write

-- -------------------------------------------------------------------------
-- FROM: email.sql
-- -------------------------------------------------------------------------
-- Email (Gmail SMTP) settings, one row per business. Run once.
create table if not exists email_settings (
  tenant_id uuid primary key references tenants(id) on delete cascade,
  enabled boolean not null default false,
  sender_email text,
  app_password text,                            -- Gmail app password, stored encrypted by the server
  from_name text,
  updated_at timestamptz not null default now()
);
alter table email_settings enable row level security;            -- no policies: only the server (service role) can read or write

-- -------------------------------------------------------------------------
-- FROM: otp.sql
-- -------------------------------------------------------------------------
-- Password reset codes sent on WhatsApp. Run once.
create table password_resets (
  id uuid primary key default gen_random_uuid(),
  key text not null,                                   -- business code + mobile
  user_id uuid references auth.users(id) on delete cascade,
  otp_hash text not null,                              -- the code itself is never stored
  expires_at timestamptz not null,
  attempts int not null default 0,
  used boolean not null default false,
  created_at timestamptz not null default now()
);
create index on password_resets (key, created_at desc);
alter table password_resets enable row level security;  -- no policies: only the server (service role) can read or write

-- -------------------------------------------------------------------------
-- FROM: mcx.sql
-- -------------------------------------------------------------------------
-- Latest gold/silver ticks, shared by all businesses. Lets the live strip work on Vercel (serverless). Run once.
create table if not exists mcx_rates (
  symbol text primary key,
  ltp numeric not null default 0, high numeric not null default 0, low numeric not null default 0, close numeric not null default 0,
  updated_at timestamptz, fetched_at timestamptz not null default now()
);
alter table mcx_rates enable row level security;   -- no policies: only the server (service role) can read or write

-- -------------------------------------------------------------------------
-- FINAL SAFETY NET: re-apply grants now that every table above exists,
-- in case 'alter default privileges' above didn't cover something.
-- -------------------------------------------------------------------------
grant usage on schema public to service_role, anon, authenticated;
grant all on all tables in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to service_role, authenticated;
