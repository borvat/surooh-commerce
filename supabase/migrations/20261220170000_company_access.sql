-- Active membership is the single source of access. A disabled membership
-- must stop working in the same transaction, including security-definer RPCs.
create table public.company_selection(
  user_id uuid primary key,
  organization_id uuid not null references public.organizations(id)
);
alter table public.company_selection enable row level security;

create or replace function public.is_org_member(_org uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select from organization_members m left join member_status s using(organization_id,user_id)
   where m.organization_id=_org and m.user_id=auth.uid() and not coalesce(s.disabled,false))
$$;

create or replace function public.has_org_role(_org uuid,_roles public.app_role[]) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce(auth.role()='service_role',false)
   or current_setting('role')='service_role'
   or (is_org_member(_org) and exists(select from organization_members m
      where organization_id=_org and user_id=auth.uid() and
       (role=any(_roles) or (role='owner' and 'admin'=any(_roles)))))
$$;

create or replace function public.current_org_id() returns uuid
language sql stable security definer set search_path=public as $$
 select m.organization_id from organization_members m join organizations o on o.id=m.organization_id
 left join company_selection s on s.user_id=m.user_id and s.organization_id=m.organization_id
 where m.user_id=auth.uid() and is_org_member(m.organization_id)
 order by (s.user_id is not null) desc,o.created_at,o.id limit 1
$$;

create function public.choose_company(_org uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if not is_org_member(_org) then raise exception 'غير مسموح'; end if;
 insert into company_selection values(auth.uid(),_org) on conflict(user_id) do update set organization_id=_org;
end $$;

create function public.section_allowed(_org uuid,_section text) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce((select case
   when m.role='owner' then true
   when _section='المستخدمون' then m.role='admin' and coalesce(p.allowed,
        not exists(select from organization_members where organization_id=_org and role='owner'))
   else coalesce(p.allowed,case
    when m.role='admin' then true
    when _section in ('الرئيسية','الدردشة') then true
    when _section='المالية' then m.role='accounting'
    when _section='التجار' then m.role in ('accounting','purchasing')
    when _section='المستودع' then m.role='warehouse'
    when _section='الطلبات' then m.role in ('ops','warehouse','accounting','readonly','viewer')
    when _section='المنتجات' then true
    else false end) end
  from organization_members m left join section_permissions p on p.user_id=m.user_id and p.organization_id=m.organization_id and p.section=_section
  where m.user_id=auth.uid() and m.organization_id=_org and is_org_member(_org)), false)
$$;

create function public.my_workspace() returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('active',current_org_id(),'companies',coalesce(jsonb_agg(jsonb_build_object(
   'id',m.organization_id,'name',o.name,'role',m.role,'sections',
    (select jsonb_agg(s) from unnest(array['الرئيسية','المنتجات','الطلبات','المستودع','القنوات','التجار','المالية','المستخدمون','الدردشة','الإعدادات']) as s
      where section_allowed(m.organization_id,s))) order by o.name),'[]'::jsonb))
 from organization_members m join organizations o on o.id=m.organization_id where m.user_id=auth.uid() and is_org_member(m.organization_id)
$$;

-- Explicit denials restrict older permissive policies too.
do $$ declare t text; section text; begin
 for t,section in select * from (values
 ('mother_products','المنتجات'),('mother_child_offers','المنتجات'),('mother_composite_lines','المنتجات'),
 ('mother_activity','المنتجات'),('mother_stock_ledger','المنتجات'),('products','المنتجات'),('channel_listings','المنتجات'),
 ('orders','الطلبات'),('order_workflow','الطلبات'),('order_workflow_lines','الطلبات'),('bol_order_imports','الطلبات'),
 ('vat_invoices','المالية'),('supplier_invoices','التجار'),('supplier_payments','التجار'),('purchase_orders','التجار'),
 ('suppliers','التجار'),('supplier_product_prices','التجار'),('warehouse_counts','المستودع'),
 ('warehouse_locations','المستودع'),('chat_threads','الدردشة'),('chat_messages','الدردشة'),
 ('platform_settings','الإعدادات'),('channel_sync_runs','القنوات')
 ) as p(t,s) loop
  execute format('create policy section_access on public.%I as restrictive for all to authenticated
      using (public.section_allowed(organization_id,%L)) with check(public.section_allowed(organization_id,%L))',t,section,section);
 end loop;
end $$;
create policy record_section on public.bol_readonly_records as restrictive for select to authenticated
 using (section_allowed(organization_id,case when kind='invoice' then 'المالية' else 'الطلبات' end));

-- Make administration auditable and prevent direct edits to the policy data.
revoke insert,update,delete on public.section_permissions,public.member_status,public.institution_requests,
 public.organization_members,public.platform_settings from authenticated,anon;
create policy own_permissions on public.section_permissions as restrictive for select to authenticated
 using(user_id=auth.uid() or section_allowed(organization_id,'المستخدمون'));
create policy own_status on public.member_status as restrictive for select to authenticated
 using(user_id=auth.uid() or section_allowed(organization_id,'المستخدمون'));
create policy requests_scope on public.institution_requests as restrictive for select to authenticated
 using(requested_by=auth.uid() or has_org_role(organization_id,array['owner']::app_role[]));
create policy member_access on public.organization_members as restrictive for select to authenticated
 using(user_id=auth.uid() or section_allowed(organization_id,'المستخدمون'));

create function public.change_member(_org uuid,_member uuid,_section text,_allow boolean)
returns void language plpgsql security definer set search_path=public as $$
declare target_role app_role;
begin
 select role into target_role from organization_members where user_id=_member and organization_id=_org for update;
 if not found or _member=auth.uid() or target_role='owner' or not section_allowed(_org,'المستخدمون')
   or ((target_role='admin' or _section='المستخدمون') and not has_org_role(_org,array['owner']::app_role[])) then
   raise exception 'غير مسموح بتغيير هذا الحساب'; end if;
 if _section='active' then
   insert into member_status(organization_id,user_id,disabled) values(_org,_member,not _allow)
   on conflict(organization_id,user_id) do update set disabled=excluded.disabled;
 elsif _section=any(array['الرئيسية','المنتجات','الطلبات','المستودع','القنوات','التجار','المالية','المستخدمون','الدردشة','الإعدادات']) then
   insert into section_permissions(organization_id,user_id,section,allowed,granted_by) values(_org,_member,_section,_allow,auth.uid())
   on conflict(organization_id,user_id,section) do update set allowed=excluded.allowed,granted_by=auth.uid(),created_at=now();
 else raise exception 'قسم غير معروف'; end if;
 insert into audit_log(entity,entity_id,action,new_data,user_id,organization_id)
 values('organization_member',_member::text,'permission',jsonb_build_object('section',_section,'allowed',_allow),auth.uid(),_org);
end $$;

create or replace function public.set_member_role(_org uuid,_email text,_role public.app_role) returns void
language plpgsql security definer set search_path=public as $$
declare uid uuid; old_role app_role;
begin
 if not section_allowed(_org,'المستخدمون') or _role='owner' then raise exception 'غير مسموح'; end if;
 select id into uid from profiles where lower(email)=lower(trim(_email));
 if uid is null then raise exception 'يلزم حساب مستقل مسجّل بهذا البريد'; end if;
 select role into old_role from organization_members where organization_id=_org and user_id=uid for update;
 if uid=auth.uid() or old_role='owner' or ((old_role='admin' or _role='admin') and not has_org_role(_org,array['owner']::app_role[])) then
   raise exception 'تغيير المشرفين للمالك فقط'; end if;
 insert into organization_members(organization_id,user_id,role) values(_org,uid,_role)
 on conflict(organization_id,user_id) do update set role=excluded.role;
 insert into audit_log(entity,entity_id,action,new_data,user_id,organization_id)
    values('organization_member',uid::text,'set_role',jsonb_build_object('role',_role),auth.uid(),_org);
end $$;

create or replace function public.remove_member(_org uuid,_user_id uuid) returns void
language sql security definer set search_path=public as $$ select change_member(_org,_user_id,'active',false) $$;

create function public.institution_action(_org uuid,_name text default null,_request uuid default null,_approve boolean default null)
returns void language plpgsql security definer set search_path=public as $$
declare rid uuid;
begin
 if _request is null then
  if not has_org_role(_org,array['admin']::app_role[]) or nullif(trim(_name),'') is null then raise exception 'غير مسموح'; end if;
  insert into institution_requests(organization_id,requested_by,institution_name) values(_org,auth.uid(),trim(_name)) returning id into rid;
 else
  if not has_org_role(_org,array['owner']::app_role[]) or _approve is null then raise exception 'للمشرف العام فقط'; end if;
  update institution_requests set status=case when _approve then 'approved' else 'rejected' end,decided_by=auth.uid()
    where id=_request and organization_id=_org and status='pending' returning id into rid;
  if not found then raise exception 'سبق اتخاذ القرار'; end if;
 end if;
 insert into audit_log(entity,entity_id,action,new_data,user_id,organization_id)
   values('institution_request',rid::text,'request',jsonb_build_object('approved',_approve),auth.uid(),_org);
end $$;
revoke all on function public.my_workspace(),public.section_allowed(uuid,text),public.choose_company(uuid),
 public.change_member(uuid,uuid,text,boolean),public.institution_action(uuid,text,uuid,boolean) from public,anon;
grant execute on function public.my_workspace(),public.section_allowed(uuid,text),public.choose_company(uuid),
 public.change_member(uuid,uuid,text,boolean),public.institution_action(uuid,text,uuid,boolean) to authenticated;
