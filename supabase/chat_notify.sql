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
