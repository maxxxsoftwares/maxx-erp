-- Stock Groups / Inventory Groups for Jewellery
-- Run after jewellery.sql

create table if not exists stock_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  metal text not null check (metal in ('Gold','Silver','Platinum','Others')),
  group_name text not null,
  round_off text,
  unit text not null check (unit in ('Gram','Kg')),
  unit_multiple numeric not null default 1 check (unit_multiple > 0),
  karat text,
  purity text,
  tag_type text,
  hsn text,
  gstin text,
  product text,
  created_at timestamptz default now(),
  unique (tenant_id, group_name)
);
alter table stock_groups enable row level security;
drop policy if exists "tenant isolation" on stock_groups;
create policy "tenant isolation" on stock_groups for all
  using (tenant_id = my_tenant()) with check (tenant_id = my_tenant());

grant all on table stock_groups to service_role;
grant select, insert, update, delete on table stock_groups to authenticated;