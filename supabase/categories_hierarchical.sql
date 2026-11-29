-- Hierarchical Stock Groups (Categories) for Jewellery
-- Run after jewellery.sql

-- Add parent_id for hierarchy and alias for Tally-style alias name
alter table item_categories add column if not exists parent_id uuid references item_categories(id) on delete set null;
alter table item_categories add column if not exists alias text;

-- Index for hierarchy queries
create index if not exists item_categories_parent_idx on item_categories (parent_id);

-- Protect from circular reference
create or replace function check_category_hierarchy() returns trigger language plpgsql as $$
declare
  v_cycle boolean;
begin
  if new.parent_id is not null then
    -- Check if setting this parent would create a cycle
    with recursive cat_tree as (
      select id, parent_id from item_categories where id = new.parent_id
      union all
      select c.id, c.parent_id from item_categories c join cat_tree ct on c.id = ct.parent_id
    )
    select exists (select 1 from cat_tree where id = new.id) into v_cycle;

    if v_cycle then
      raise exception 'Circular reference detected in category hierarchy';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_check_category_hierarchy on item_categories;
create trigger trg_check_category_hierarchy before insert or update of parent_id on item_categories
  for each row execute function check_category_hierarchy();

-- Update unique constraint to allow same name under different parents
alter table item_categories drop constraint if exists item_categories_tenant_id_name_key;
alter table item_categories add constraint item_categories_tenant_id_name_parent_key unique (tenant_id, name, parent_id);

grant all on table item_categories to service_role;
grant select, insert, update, delete on table item_categories to authenticated;