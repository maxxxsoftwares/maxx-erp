-- Karat Master for Jewellery Stock Groups
-- Run after stock_groups.sql

create table if not exists karat_master (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  karat text not null,
  purity numeric not null check (purity >= 0 and purity <= 100),
  is_default boolean not null default false,
  created_at timestamptz default now(),
  unique (tenant_id, karat)
);
alter table karat_master enable row level security;
drop policy if exists "tenant isolation" on karat_master;
create policy "tenant isolation" on karat_master for all
  using (tenant_id = my_tenant()) with check (tenant_id = my_tenant());

grant all on table karat_master to service_role;
grant select, insert, update, delete on table karat_master to authenticated;