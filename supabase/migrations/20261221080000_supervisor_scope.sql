-- A company role alone is not a store assignment. In a company with
-- stores, a supervisor needs at least one current assignment. Owners keep
-- access to assign the supervisor. Operational staff still need their
-- separate company membership and section grants for daily tasks.
create index assigned_company_stores on public.sales_channels(organization_id,supervisor_id) where not is_demo;
create or replace function public.is_org_member(_org uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select from organization_members m left join member_status s using(organization_id,user_id)
   where m.organization_id=_org and m.user_id=auth.uid() and not coalesce(s.disabled,false) and
    (m.role<>'admin' or exists(select from sales_channels c where c.organization_id=_org and not c.is_demo and c.supervisor_id=m.user_id)
      or not exists(select from sales_channels c where c.organization_id=_org and not c.is_demo)))
$$;

-- Check the specific store in addition to the membership. An administrator
-- assigned to one store cannot register, change or sync another one.
create function public.may_manage_store(_channel uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select from sales_channels c where c.id=_channel
  and section_allowed(c.organization_id,'القنوات')
  and (has_org_role(c.organization_id,array['owner']::app_role[])
   or (has_org_role(c.organization_id,array['admin']::app_role[]) and c.supervisor_id=auth.uid())))
$$;
revoke all on function public.may_manage_store(uuid) from public,anon;
grant execute on function public.may_manage_store(uuid) to authenticated;
create policy assigned_store on public.sales_channels as restrictive for select to authenticated using(may_manage_store(id));
create policy assigned_store_events on public.store_activity as restrictive for select to authenticated using(may_manage_store(channel_id));
create policy assigned_store_runs on public.channel_sync_runs as restrictive for select to authenticated using(may_manage_store(channel_id));

create or replace function public.channel_credential_status()
returns table(channel_id uuid, client_id_last4 text,status text,last_error text,updated_at timestamptz)
language sql stable security definer set search_path=public as $$
 select c.channel_id,c.client_id_last4,c.status,c.last_error,c.updated_at from channel_credentials c
 where may_manage_store(c.channel_id)
$$;

alter function public.save_store_setup(uuid,text,jsonb) rename to apply_store_setup;
alter function public.set_channel_auto_sync(uuid,boolean,integer) rename to apply_sync_settings;
revoke all on function public.apply_store_setup(uuid,text,jsonb),public.apply_sync_settings(uuid,boolean,integer)
 from public,anon,authenticated;
create function public.save_store_setup(_channel uuid,_event text,_profile jsonb) returns void
language plpgsql security definer set search_path=public as $$
begin
 perform 1 from sales_channels where id=_channel for update;
 if not may_manage_store(_channel) then raise exception 'غير مسموح بإدارة هذا المتجر'; end if;
 perform apply_store_setup(_channel,_event,_profile);
end $$;
create function public.set_channel_auto_sync(_channel_id uuid,_enabled boolean,_interval_minutes integer) returns void
language plpgsql security definer set search_path=public as $$
begin
 perform 1 from sales_channels where id=_channel_id for update;
 if not may_manage_store(_channel_id) then raise exception 'غير مسموح بإدارة هذا المتجر'; end if;
 perform apply_sync_settings(_channel_id,_enabled,_interval_minutes);
end $$;
revoke all on function public.save_store_setup(uuid,text,jsonb),public.set_channel_auto_sync(uuid,boolean,integer) from public,anon;
grant execute on function public.save_store_setup(uuid,text,jsonb),public.set_channel_auto_sync(uuid,boolean,integer) to authenticated;

-- An explicitly delegated administrator can manage only their own
-- sections. This also covers role changes and reactivation.
alter function public.change_member(uuid,uuid,text,boolean) rename to apply_member_change;
alter function public.set_member_role(uuid,text,public.app_role) rename to apply_member_role;
revoke all on function public.apply_member_change(uuid,uuid,text,boolean),public.apply_member_role(uuid,text,public.app_role)
 from public,anon,authenticated;
create function public.check_delegation(_org uuid,_member uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
 if not has_org_role(_org,array['owner']::app_role[]) and
  exists(select from unnest(array['الرئيسية','المنتجات','الطلبات','المستودع','القنوات','التجار','المالية','المستخدمون','الدردشة','الإعدادات']) t
    where section_for_member(_org,_member,t) and not section_allowed(_org,t)) then
   raise exception 'لا يمكنك تفويض صلاحيات خارج نطاقك';
 end if;
end $$;
revoke all on function public.check_delegation(uuid,uuid) from public,anon,authenticated;
create function public.change_member(_org uuid,_member uuid,_section text,_allow boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
 perform 1 from organizations where id=_org for update;
 if _section<>'active' and not section_allowed(_org,_section) then raise exception 'تجاوز نطاق التفويض'; end if;
 perform apply_member_change(_org,_member,_section,_allow);
 if _section='active' and _allow then perform check_delegation(_org,_member); end if;
end $$;
create function public.set_member_role(_org uuid,_email text,_role public.app_role) returns void
language plpgsql security definer set search_path=public as $$
declare member_id uuid;
begin
 perform apply_member_role(_org,_email,_role);
 select id into strict member_id from profiles where lower(email)=lower(trim(_email));
 perform check_delegation(_org,member_id);
end $$;
revoke all on function public.change_member(uuid,uuid,text,boolean),public.set_member_role(uuid,text,public.app_role)
 from public,anon;
grant execute on function public.change_member(uuid,uuid,text,boolean),public.set_member_role(uuid,text,public.app_role)
 to authenticated;

-- Apply section checks to the supporting tables of the earlier screens.
-- Indirect children already query their parent through its own RLS policy.
do $$ declare t text; section text; begin
 for t,section in select * from (values
 ('automation_rules','الإعدادات'),('bol_account_shipping_defaults','القنوات'),('bol_accounts','القنوات'),
 ('bol_shipping_labels','الطلبات'),('channel_sync_outbox','القنوات'),('components','المستودع'),
 ('cycle_counts','المستودع'),('goods_receipt_lines','التجار'),('goods_receipts','التجار'),
 ('inventory_outbox','القنوات'),('location_movements','المستودع'),('location_stock','المستودع'),
 ('mother_account_policies','القنوات'),('mother_bol_data_change_log','المنتجات'),
 ('mother_reference_aliases','المنتجات'),('mother_reference_review_queue','المنتجات'),
 ('mother_reservations','الطلبات'),('mother_stock_push_outbox','القنوات'),('pick_list_lines','الطلبات'),
 ('pick_lists','الطلبات'),('pick_waves','الطلبات'),('product_attributes','المنتجات'),('product_costs','المالية'),
 ('product_families','المنتجات'),('product_review_decisions','المنتجات'),('purchase_order_lines','التجار'),
 ('repricer_decisions','القنوات'),('return_cases','الطلبات'),('return_lines','الطلبات'),('returns','الطلبات'),
 ('sales_channel_children','المنتجات'),('scarcity_allocations','المستودع'),('service_tickets','الدردشة'),
 ('shipments','الطلبات'),('stock_movements','المستودع'),('stock_transfers','المستودع'),
 ('supplier_scorecards','التجار'),('warehouses','المستودع'),('webhook_outbox','القنوات')
 ) as p(t,s) loop
  execute format('create policy supporting_section on public.%I as restrictive for all to authenticated
      using (public.section_allowed(organization_id,%L)) with check(public.section_allowed(organization_id,%L))',t,section,section);
 end loop;
 for t in select unnest(array['v_stock_reconciliation','v_component_availability','v_product_availability',
     'v_listing_sync','v_reorder_suggestions']) loop
  execute format('alter view public.%I set (security_invoker=true)',t);
 end loop;
end $$;

revoke all on function public.can_operate(uuid),public.can_purchase(uuid),public.apply_location_delta(uuid,uuid,integer,text,text,uuid),
 public.receive_goods(uuid,uuid,jsonb),public.mother_transition(uuid,text,text,text) from public,anon;
grant execute on function public.can_operate(uuid),public.can_purchase(uuid),public.apply_location_delta(uuid,uuid,integer,text,text,uuid),
 public.receive_goods(uuid,uuid,jsonb),public.mother_transition(uuid,text,text,text) to authenticated;
revoke all on function public.update_child_recipe() from public,anon,authenticated;

