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
