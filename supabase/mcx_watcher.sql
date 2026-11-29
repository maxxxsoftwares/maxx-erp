-- MCX Watcher Settings & POS Published Rates
-- Run after mcx.sql

-- 1. Watcher settings (one row per tenant, managed by owner/manager)
create table if not exists mcx_watcher_settings (
  tenant_id uuid primary key references tenants(id) on delete cascade,
  live_feed_enabled boolean not null default false,     -- poll MCX hub continuously (1s interval)
  push_interval_sec int not null default 60,            -- routine broadcast interval (seconds)
  swing_limit numeric not null default 200,             -- instant push if gold moves by this much (₹ per 10g)
  auto_broadcast boolean not null default true,         -- enable automatic pushes
  gold_badla numeric not null default 0,                -- badla adjustment ₹ per 10g (added to MCX 995)
  silver_badla numeric not null default 0,              -- badla adjustment ₹ per 1kg (added to MCX 999)
  old_gold_diff numeric not null default 150,           -- purchase discount ₹ per gram (selling - this = buy rate)
  updated_at timestamptz not null default now()
);
alter table mcx_watcher_settings enable row level security;
create policy "owner manage watcher" on mcx_watcher_settings for all
  using (tenant_id = my_tenant() and (select role from profiles where id = auth.uid()) in ('owner','manager'))
  with check (tenant_id = my_tenant() and (select role from profiles where id = auth.uid()) in ('owner','manager'));

-- 2. Published POS rates (what salesman/operator/customer see)
-- Updated by owner/manager via manual push or auto-broadcast
create table if not exists pos_rates (
  tenant_id uuid not null references tenants(id) on delete cascade,
  metal_type text not null check (metal_type in ('GOLD_SELL','GOLD_BUY_OLD','SILVER_SELL')),
  purity text not null,                                 -- '24K','22K','20K','18K','999'
  rate_per_gram numeric not null check (rate_per_gram >= 0),
  source text not null default 'manual' check (source in ('manual','auto_interval','auto_volatility','startup','live_feed')),
  published_at timestamptz not null default now(),
  published_by uuid references auth.users(id),
  mcx_gold_995_ltp numeric,                             -- anchor MCX gold 995 price at publish time
  mcx_silver_ltp numeric,                               -- anchor MCX silver price at publish time
  primary key (tenant_id, metal_type, purity)
);
alter table pos_rates enable row level security;
-- Owner/manager can read/write; other roles can only read
create policy "owner manage pos_rates" on pos_rates for all
  using (tenant_id = my_tenant() and (select role from profiles where id = auth.uid()) in ('owner','manager'))
  with check (tenant_id = my_tenant() and (select role from profiles where id = auth.uid()) in ('owner','manager'));
create policy "staff read pos_rates" on pos_rates for select
  using (tenant_id = my_tenant());

-- 3. Broadcast pulse flag (for real-time UI updates via polling)
create table if not exists pos_rate_broadcast_flags (
  tenant_id uuid primary key references tenants(id) on delete cascade,
  version bigint not null default 1,
  last_reason text,
  updated_at timestamptz not null default now()
);
alter table pos_rate_broadcast_flags enable row level security;
create policy "owner manage pulse" on pos_rate_broadcast_flags for all
  using (tenant_id = my_tenant() and (select role from profiles where id = auth.uid()) in ('owner','manager'))
  with check (tenant_id = my_tenant() and (select role from profiles where id = auth.uid()) in ('owner','manager'));
create policy "staff read pulse" on pos_rate_broadcast_flags for select
  using (tenant_id = my_tenant());

-- 4. Helper: recompute all selling/buying rates from MCX + badla + diff
create or replace function recompute_pos_rates(
  p_gold_mcx_995 numeric,
  p_silver_mcx numeric,
  p_gold_badla numeric default 0,
  p_silver_badla numeric default 0,
  p_old_gold_diff numeric default 150
) returns table(metal_type text, purity text, rate_per_gram numeric) language plpgsql as $$
declare
  v_eff_gold_10g numeric;
  v_pure_gold_1g numeric;
  v_eff_silver_1kg numeric;
begin
  -- Gold selling rates (per gram)
  if p_gold_mcx_995 > 0 then
    v_eff_gold_10g := p_gold_mcx_995 + p_gold_badla;
    v_pure_gold_1g := (v_eff_gold_10g / 10) / 0.995;  -- 99.5% purity baseline

    return query select 'GOLD_SELL', '24K', round(v_pure_gold_1g, 2);
    return query select 'GOLD_SELL', '22K', round(v_pure_gold_1g * 0.916, 2);
    return query select 'GOLD_SELL', '20K', round(v_pure_gold_1g * 0.833, 2);
    return query select 'GOLD_SELL', '18K', round(v_pure_gold_1g * 0.750, 2);

    -- Old gold purchase rates (selling - diff)
    return query select 'GOLD_BUY_OLD', '24K', greatest(0, round(v_pure_gold_1g - p_old_gold_diff, 2));
    return query select 'GOLD_BUY_OLD', '22K', greatest(0, round(v_pure_gold_1g * 0.916 - p_old_gold_diff * 0.916, 2));
    return query select 'GOLD_BUY_OLD', '20K', greatest(0, round(v_pure_gold_1g * 0.833 - p_old_gold_diff * 0.833, 2));
    return query select 'GOLD_BUY_OLD', '18K', greatest(0, round(v_pure_gold_1g * 0.750 - p_old_gold_diff * 0.750, 2));
  end if;

  -- Silver selling rate (per gram)
  if p_silver_mcx > 0 then
    v_eff_silver_1kg := p_silver_mcx + p_silver_badla;
    return query select 'SILVER_SELL', '999', round(v_eff_silver_1kg / 1000, 2);
  end if;
end $$;

-- 5. Publish computed rates to pos_rates and bump broadcast flag
create or replace function publish_pos_rates(
  p_reason text default 'manual',
  p_gold_mcx_995 numeric default null,
  p_silver_mcx numeric default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_tid uuid := my_tenant();
  v_settings mcx_watcher_settings%rowtype;
  v_gold numeric;
  v_silver numeric;
  v_actor uuid := auth.uid();
  rec record;
begin
  -- Load watcher settings (badla, diff)
  select * into v_settings from mcx_watcher_settings where tenant_id = v_tid;
  if not found then
    v_settings.gold_badla := 0;
    v_settings.silver_badla := 0;
    v_settings.old_gold_diff := 150;
  end if;

  -- Use provided MCX rates or fetch latest from mcx_rates
  if p_gold_mcx_995 is not null then
    v_gold := p_gold_mcx_995;
  else
    select ltp into v_gold from mcx_rates where symbol = 'GOLD';
  end if;

  if p_silver_mcx is not null then
    v_silver := p_silver_mcx;
  else
    select ltp into v_silver from mcx_rates where symbol = 'SILVER';
  end if;

  if v_gold is null or v_gold <= 0 then
    raise exception 'No valid MCX gold rate available';
  end if;

  -- Upsert all computed rates
  for rec in select * from recompute_pos_rates(v_gold, v_silver, v_settings.gold_badla, v_settings.silver_badla, v_settings.old_gold_diff) loop
    insert into pos_rates (tenant_id, metal_type, purity, rate_per_gram, source, published_by, mcx_gold_995_ltp, mcx_silver_ltp)
    values (v_tid, rec.metal_type, rec.purity, rec.rate_per_gram, p_reason, v_actor, v_gold, v_silver)
    on conflict (tenant_id, metal_type, purity) do update set
      rate_per_gram = excluded.rate_per_gram,
      source = excluded.source,
      published_by = excluded.published_by,
      mcx_gold_995_ltp = excluded.mcx_gold_995_ltp,
      mcx_silver_ltp = excluded.mcx_silver_ltp,
      published_at = now();
  end loop;

  -- Bump broadcast pulse
  insert into pos_rate_broadcast_flags (tenant_id, version, last_reason, updated_at)
  values (v_tid, 1, p_reason, now())
  on conflict (tenant_id) do update set
    version = pos_rate_broadcast_flags.version + 1,
    last_reason = excluded.last_reason,
    updated_at = now();
end $$;

-- 6. Auto-broadcast check function (called by scheduled job or edge function)
create or replace function check_auto_broadcast() returns void language plpgsql security definer set search_path = public as $$
declare
  v_settings mcx_watcher_settings%rowtype;
  v_flag pos_rate_broadcast_flags%rowtype;
  v_gold numeric;
  v_swing numeric;
  v_elapsed interval;
begin
  -- Only run for tenants with auto_broadcast enabled
  for v_settings in
    select * from mcx_watcher_settings where auto_broadcast = true
  loop
    -- Get latest MCX gold rate
    select ltp into v_gold from mcx_rates where symbol = 'GOLD';
    if v_gold is null or v_gold <= 0 then
      continue;
    end if;

    -- Get last broadcast state
    select * into v_flag from pos_rate_broadcast_flags where tenant_id = v_settings.tenant_id;
    if not found then
      -- First time: publish startup rates
      perform publish_pos_rates('startup', v_gold, null);
      continue;
    end if;

    -- Check volatility swing
    v_swing := abs(v_gold - coalesce(v_flag.last_reason, '')::numeric); -- using mcx_gold_995_ltp from pos_rates would be better
    -- Actually, let's get the last published gold MCX from pos_rates
    select mcx_gold_995_ltp into v_swing from pos_rates
    where tenant_id = v_settings.tenant_id and metal_type = 'GOLD_SELL' and purity = '24K';
    v_swing := abs(v_gold - coalesce(v_swing, v_gold));

    if v_swing >= v_settings.swing_limit then
      perform publish_pos_rates('auto_volatility_' || round(v_swing)::text, v_gold, null);
      continue;
    end if;

    -- Check routine interval
    v_elapsed := now() - v_flag.updated_at;
    if v_elapsed >= make_interval(secs => v_settings.push_interval_sec) then
      perform publish_pos_rates('auto_interval', v_gold, null);
    end if;
  end loop;
end $$;

-- 7. Seed default settings for existing tenants
insert into mcx_watcher_settings (tenant_id, live_feed_enabled, push_interval_sec, swing_limit, auto_broadcast, gold_badla, silver_badla, old_gold_diff)
select id, false, 60, 200, true, 0, 0, 150 from tenants
on conflict (tenant_id) do nothing;

-- Grant for service role
grant all on table mcx_watcher_settings, pos_rates, pos_rate_broadcast_flags to service_role;
grant select, insert, update, delete on table mcx_watcher_settings, pos_rates, pos_rate_broadcast_flags to authenticated;