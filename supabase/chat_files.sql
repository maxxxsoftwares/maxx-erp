-- Add file attachment support to messages table
alter table messages add column if not exists file_url text;
alter table messages add column if not exists file_type text;
alter table messages add column if not exists file_name text;

-- Updated staff message sender with file support
create or replace function send_staff_message(to_customer uuid, body text, file_url text default null, file_type text default null, file_name text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  if is_customer() then raise exception 'Customers use send_message'; end if;
  insert into messages(tenant_id, customer_id, sender, sender_role, body, file_url, file_type, file_name, read_by_staff, read_by_customer)
  values (my_tenant(), to_customer, auth.uid(), 'staff', body, file_url, file_type, file_name, true, false) returning id into mid;
  return mid;
end $$;

-- Updated customer message sender with file support
create or replace function send_message(body text, file_url text default null, file_type text default null, file_name text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare mid uuid; cid uuid;
begin
  cid := case when is_customer() then auth.uid() else null end;
  if cid is null then raise exception 'Use send_staff_message to reply as staff'; end if;
  insert into messages(tenant_id, customer_id, sender, sender_role, body, file_url, file_type, file_name, read_by_customer, read_by_staff)
  values (my_tenant(), cid, auth.uid(), 'customer', body, file_url, file_type, file_name, true, false) returning id into mid;
  return mid;
end $$;
