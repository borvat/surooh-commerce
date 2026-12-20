-- The directory is limited to already authenticated identities.
-- A staff code identifies a membership. It is not a login credential.
alter table public.organization_members
 add column staff_code text not null default upper(left(replace(gen_random_uuid()::text,'-',''),12)) unique,
 add column last_seen_at timestamptz;
alter table public.institution_requests
 add column target_org uuid references public.organizations,
 add column decided_at timestamptz;
create index if not exists member_events_by_actor on public.audit_log(organization_id,user_id,created_at desc);

create or replace function public.bootstrap_user() returns text
language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); current_role_name app_role; tenant uuid;
begin
 if uid is null then raise exception 'يلزم تسجيل الدخول'; end if;
 insert into profiles(id,email) values(uid,auth.jwt()->>'email')
  on conflict(id) do update set email=excluded.email
    where excluded.email is not null and profiles.email is distinct from excluded.email;
 tenant:=current_org_id();
 update organization_members set last_seen_at=now() where organization_id=tenant and user_id=uid
    and (last_seen_at is null or last_seen_at<now()-interval '2 minutes');
 select role into current_role_name from organization_members where user_id=uid and organization_id=tenant;
 return current_role_name::text;
end $$;

create function public.section_for_member(_org uuid,_user uuid,_section text) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce((select case
   when m.role='owner' then true
   when _section='المستخدمون' then m.role='admin' and coalesce(p.allowed,false)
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
  where m.user_id=_user and m.organization_id=_org and (_user=auth.uid() or (is_org_member(_org) and has_org_role(_org,array['admin']::app_role[])))), false)
$$;
revoke all on function public.section_for_member(uuid,uuid,text) from public,anon,authenticated;
create or replace function public.section_allowed(_org uuid,_section text) returns boolean
language sql stable security definer set search_path=public as $$
 select is_org_member(_org) and section_for_member(_org,auth.uid(),_section)
$$;

create view public.company_directory with (security_barrier=true) as
 select m.organization_id,m.user_id,m.role,m.created_at,m.last_seen_at,m.staff_code,
  p.email,p.display_name,coalesce(ms.disabled,false) as disabled,
  array(select s from unnest(array['الرئيسية','المنتجات','الطلبات','المستودع','القنوات','التجار','المالية','المستخدمون','الدردشة','الإعدادات']) as s
    where section_for_member(m.organization_id,m.user_id,s)) as sections
 from organization_members m left join profiles p on p.id=m.user_id left join member_status ms using(organization_id,user_id)
 where is_org_member(m.organization_id) and (m.user_id=auth.uid() or section_allowed(m.organization_id,'المستخدمون'));
-- Only the minimum activity metadata is visible here. No copies of changes
-- to bank fields, raw requests, secrets or customer data.
create view public.member_activity with (security_barrier=true) as
 select id::text as id,organization_id,user_id actor,entity,entity_id,action,created_at
 from audit_log where section_allowed(organization_id,'المستخدمون') or
 (is_org_member(organization_id) and user_id=auth.uid());
revoke all on public.company_directory,public.member_activity from public,anon,authenticated;
grant select on public.company_directory,public.member_activity to authenticated;
grant execute on function public.section_for_member(uuid,uuid,text) to authenticated;
create policy protect_audit on public.audit_log as restrictive for select to authenticated
 using (has_org_role(organization_id,array['owner']::app_role[]));
create policy protect_org_events on public.org_audit_log as restrictive for select to authenticated
 using(section_allowed(organization_id,'المستخدمون'));
create policy protect_company_profile on public.organizations as restrictive for select to authenticated
 using (section_allowed(id,'القنوات') and has_org_role(id,array['admin']::app_role[]));
create policy protect_org_requests on public.institution_requests as restrictive for select to authenticated
 using (has_org_role(organization_id,array['admin']::app_role[]));
create or replace function public.channel_credential_status()
returns table(channel_id uuid, client_id_last4 text,status text,last_error text,updated_at timestamptz)
language sql stable security definer set search_path=public as $$
 select c.channel_id,c.client_id_last4,c.status,c.last_error,c.updated_at from channel_credentials c
 where section_allowed(c.organization_id,'القنوات') and has_org_role(c.organization_id,array['admin']::app_role[])
$$;
-- Internal accounting helpers and outbound job preparation are not browser RPCs.
revoke execute on function public.mother_plan_pushes(uuid),public.mother_account_pool(uuid,uuid,uuid)
 from public,anon,authenticated;

-- A disabled or reassigned supervisor no longer represents that store.
create function public.unassign_inactive_supervisor() returns trigger language plpgsql security definer set search_path=public as $$
begin
 update sales_channels set supervisor_id=null,setup_version=setup_version+1,updated_at=now()
  where organization_id=new.organization_id and supervisor_id=new.user_id;
 return new;
end $$;
create trigger unassign_disabled after insert or update of disabled on public.member_status
 for each row when (new.disabled) execute function public.unassign_inactive_supervisor();
create trigger unassign_reassigned after update of role on public.organization_members
 for each row when(old.role='admin' and new.role<>'admin') execute function public.unassign_inactive_supervisor();
revoke all on function public.unassign_inactive_supervisor() from public,anon,authenticated;

create or replace function public.set_member_role(_org uuid,_email text,_role public.app_role) returns void
language plpgsql security definer set search_path=public as $$
declare uid uuid; old_role app_role;
begin
 perform 1 from organizations where id=_org for update;
 if not section_allowed(_org,'المستخدمون') or _role='owner' or _role is null then raise exception 'غير مسموح'; end if;
 begin
   select id into strict uid from profiles where lower(email)=lower(trim(_email));
 exception when no_data_found or too_many_rows then raise exception 'يلزم حساب واحد مستقل مسجّل بهذا البريد'; end;
 select role into old_role from organization_members where organization_id=_org and user_id=uid for update;
 if uid=auth.uid() or old_role='owner' or ((old_role='admin' or _role='admin') and not has_org_role(_org,array['owner']::app_role[])) then
   raise exception 'تغيير المشرفين للمشرف العام فقط'; end if;
 if old_role is distinct from _role then
   -- Keep explicit denials on a role change, never carry elevated grants over.
   update section_permissions set allowed=false,granted_by=auth.uid(),created_at=now() where organization_id=_org and user_id=uid and allowed;
 end if;
 insert into organization_members(organization_id,user_id,role) values(_org,uid,_role)
 on conflict(organization_id,user_id) do update set role=excluded.role;
 insert into audit_log(entity,entity_id,action,old_data,new_data,user_id,organization_id)
 values('organization_member',uid::text,'set_role',jsonb_build_object('role',old_role),jsonb_build_object('role',_role),auth.uid(),_org);
end $$;

create function public.set_personal_details(_name text) returns void language plpgsql security definer set search_path=public as $$
begin
 if nullif(trim(_name),'') is null or length(_name)>100 or current_org_id() is null then raise exception 'تحقق من الاسم'; end if;
 update profiles set display_name=trim(_name) where id=auth.uid();
 insert into audit_log(entity,entity_id,action,user_id,organization_id) values('profile',auth.uid()::text,'name',auth.uid(),current_org_id());
end $$;

create or replace function public.institution_action(_org uuid,_name text default null,_request uuid default null,_approve boolean default null)
returns void language plpgsql security definer set search_path=public as $$
declare rid uuid; org uuid; req institution_requests; responsible uuid;
begin
 if _request is null then
  if not has_org_role(_org,array['admin']::app_role[]) or nullif(trim(_name),'') is null or length(trim(_name))>140 then raise exception 'غير مسموح'; end if;
  perform 1 from organizations where id=_org for update;
  if exists(select from institution_requests where organization_id=_org and lower(institution_name)=lower(trim(_name)) and status in ('pending','approved'))
   then raise exception 'سبق تسجيل طلب بهذه البيانات'; end if;
  insert into institution_requests(organization_id,requested_by,institution_name) values(_org,auth.uid(),trim(_name)) returning id into rid;
 else
  if not has_org_role(_org,array['owner']::app_role[]) or _approve is null then raise exception 'للمشرف العام فقط'; end if;
  select * into req from institution_requests where id=_request and organization_id=_org and status='pending' for update;
  if not found then raise exception 'سبق اتخاذ القرار'; end if;
  if _approve then
    select m.user_id into responsible from organization_members m left join member_status s using(organization_id,user_id)
      where m.user_id=req.requested_by and m.organization_id=_org and m.role='admin' and not coalesce(s.disabled,false) for update of m;
    if req.requested_by<>auth.uid() and responsible is null then raise exception 'مقدّم الطلب ليس مشرفًا نشطًا'; end if;
    insert into organizations(name,slug) values(req.institution_name,'company-'||req.id::text) returning id into org;
    insert into organization_members(organization_id,user_id,role)
     select org,m.user_id,'owner' from organization_members m left join member_status s using(organization_id,user_id)
     where m.organization_id=_org and m.role='owner' and not coalesce(s.disabled,false);
    if responsible is not null then
     insert into organization_members(organization_id,user_id,role) values(org,responsible,'admin');
    end if;
    -- The draft is local only. It has no credentials, sync or live offers.
    insert into sales_channels(organization_id,code,name,provider,status,active,is_demo,auto_sync_enabled,supervisor_id)
      values(org,'BOL',req.institution_name,'bol','not_connected',false,false,false,responsible);
  end if;
  update institution_requests set status=case when _approve then 'approved' else 'rejected' end,
    target_org=org,decided_by=auth.uid(),decided_at=now() where id=req.id returning id into rid;
 end if;
 insert into audit_log(entity,entity_id,action,new_data,user_id,organization_id)
   values('institution_request',rid::text,case when _approve then 'approve' when not _approve then 'reject' else 'request' end,
   jsonb_build_object('target',org),auth.uid(),_org);
end $$;
revoke all on function public.set_personal_details(text) from public,anon;
grant execute on function public.set_personal_details(text) to authenticated;

