-- HSN Master with GST Rates
-- Run after karat_master.sql

create table if not exists hsn_master (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default my_tenant() references tenants(id) on delete cascade,
  hsn_code text not null,
  product text,
  chapter text,
  heading text,
  subheading text,
  gst_rate numeric not null default 18 check (gst_rate >= 0),
  created_at timestamptz default now(),
  unique (tenant_id, hsn_code)
);
alter table hsn_master enable row level security;
drop policy if exists "tenant isolation" on hsn_master;
create policy "tenant isolation" on hsn_master for all
  using (tenant_id = my_tenant()) with check (tenant_id = my_tenant());

grant all on table hsn_master to service_role;
grant select, insert, update, delete on table hsn_master to authenticated;