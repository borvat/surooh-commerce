-- A verified retailer identity and an editable local store profile have
-- different trust boundaries. Store setup never copies another company's data.
alter table public.sales_channels
 add column onboarding_state text not null default 'draft' check(onboarding_state in ('draft','review','active','paused')),
 add column official_email text,
 add column supervisor_id uuid,
 add column setup_version int not null default 0;

create table public.company_invoicing(
 organization_id uuid primary key references public.organizations,
 prefix text not null default 'INV' check(prefix ~ '^[A-Za-z0-9_-]{1,18}$'),
 next_number bigint not null default 1 check(next_number between 1 and 999999999),
 template text not null default 'classic' check(template in ('classic','compact')),
 accent text not null default '#0059d5' check(accent~'^#[0-9a-fA-F]{6}$'),
 vat_bps int check(vat_bps between 0 and 10000),
 thank_you text check(length(thank_you)<=500),
 updated_at timestamptz not null default now()
);
create table public.store_activity(
 id bigint generated always as identity primary key,
 organization_id uuid not null references public.organizations,
 channel_id uuid references public.sales_channels,
 actor uuid default auth.uid(), event text not null,
 created_at timestamptz not null default now()
);
alter table public.company_invoicing enable row level security;
alter table public.store_activity enable row level security;
revoke all on public.company_invoicing, public.store_activity from public,anon,authenticated;
grant select on public.company_invoicing,public.store_activity to authenticated;
create policy manage_invoices on public.company_invoicing for select to authenticated using(
 section_allowed(organization_id,'المالية') or (section_allowed(organization_id,'القنوات') and has_org_role(organization_id,array['admin']::app_role[])));
create policy read_setup_log on public.store_activity for select to authenticated using(
 section_allowed(organization_id,'القنوات') and has_org_role(organization_id,array['admin']::app_role[]));

-- Orders and the dashboard need store names and source health, not the
-- financial details of the company or the configuration of a connector.
create view public.channel_summary with (security_barrier=true) as
 select id,organization_id,name,store_name,provider,account_label,status,sync_status,
 case when section_allowed(organization_id,'القنوات') then sync_error end sync_error,
 last_order_sync_at,last_auto_sync_at,sync_sources,is_demo,active
 from public.sales_channels where is_org_member(organization_id) and
 (section_allowed(organization_id,'القنوات') or section_allowed(organization_id,'الرئيسية') or
  section_allowed(organization_id,'الطلبات') or section_allowed(organization_id,'المالية'));
revoke all on public.channel_summary from public,anon;
grant select on public.channel_summary to authenticated;
create policy store_admin_only on public.sales_channels as restrictive for select to authenticated
 using (section_allowed(organization_id,'القنوات') and has_org_role(organization_id,array['admin']::app_role[]));
revoke insert,update,delete on public.sales_channels, public.organizations from authenticated,anon;
revoke all on function public.set_channel_company(uuid,jsonb),public.set_store_profile(uuid,jsonb),
 public.set_channel_status(uuid,text,text),public.set_org_profile(uuid,jsonb) from public,anon,authenticated;

create or replace function public.set_channel_retailer(_channel_id uuid,_info jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare c sales_channels; shop text:=nullif(trim(_info->>'displayName'),'');
 legal text:=coalesce(nullif(_info->>'legalName',''),nullif(_info->>'companyName',''),nullif(_info#>>'{company,name}',''));
 kvk text:=coalesce(nullif(_info->>'kvkNumber',''),nullif(_info->>'chamberOfCommerceNumber',''),nullif(_info#>>'{company,kvkNumber}',''));
 vat text:=coalesce(nullif(_info->>'vatNumber',''),nullif(_info->>'vatIdentificationNumber',''),nullif(_info#>>'{company,vatNumber}',''));
 mail text:=coalesce(nullif(_info->>'email',''),nullif(_info->>'emailAddress',''),nullif(_info#>>'{company,email}',''));
begin
 select * into strict c from sales_channels where id=_channel_id and provider='bol' and not is_demo for update;
 if c.retailer_id is not null and nullif(_info->>'retailerId','') is not null and c.retailer_id<>_info->>'retailerId'
  then raise exception 'هوية الحساب الواردة لا تطابق الحساب المعتمد'; end if;
 if jsonb_typeof(_info) is distinct from 'object' or (shop is null and nullif(_info->>'retailerId','') is null)
   then raise exception 'تعذّر إثبات هوية المتجر من الرد'; end if;
 update sales_channels set
  retailer_id=coalesce(nullif(_info->>'retailerId',''),retailer_id),
  retailer_name=coalesce(shop,retailer_name),store_name=coalesce(shop,store_name),account_label=coalesce(shop,account_label),
  legal_name=coalesce(legal,legal_name),kvk_number=coalesce(kvk,kvk_number),vat_number=coalesce(vat,vat_number),
  official_email=coalesce(mail,official_email),contact_email=coalesce(mail,contact_email),
  retailer_info=_info,retailer_synced_at=now() where id=c.id;
end $$;
revoke all on function public.set_channel_retailer(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.set_channel_retailer(uuid,jsonb) to service_role;

create or replace function public.save_store_setup(_channel uuid,_event text,_profile jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare c sales_channels; p sales_channels; setup company_invoicing; new_supervisor uuid;
begin
 select * into strict c from sales_channels where id=_channel and not is_demo for update;
 if not has_org_role(c.organization_id,array['admin']::app_role[]) or not section_allowed(c.organization_id,'القنوات') then
    raise exception 'إدارة المتجر تتطلب صلاحية مشرف'; end if;
 if _profile?'setup_version' and (_profile->>'setup_version')::int is distinct from c.setup_version then
    raise exception 'تعدّلت بيانات الإعداد، أعد تحميل الصفحة'; end if;
 if _event='profile' then
   p:=jsonb_populate_record(c,_profile);
   if p.logo_data is not null and (p.logo_data!~'^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$' or length(p.logo_data)>2800000) then raise exception 'ملف الشعار غير صالح'; end if;
   if c.official_email is null and p.contact_email is not null and (
     p.contact_email!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or
     (p.contact_email is distinct from c.contact_email and p.contact_email is distinct from _profile->>'email_confirmation')) then
    raise exception 'تحقق من البريد وتأكيده'; end if;
   if p.iban is not null and upper(replace(p.iban,' ','')) !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then raise exception 'صيغة IBAN غير صحيحة'; end if;
   if p.website is not null and p.website!~'^https?://[^[:space:]]+$' then raise exception 'رابط الموقع غير صالح'; end if;
   update sales_channels set address_line1=p.address_line1,address_line2=p.address_line2,postal_code=p.postal_code,
    city=p.city,country=coalesce(p.country,c.country),returns_address=p.returns_address,contact_phone=p.contact_phone,
    website=p.website,contact_email=coalesce(c.official_email,p.contact_email),iban=upper(replace(p.iban,' ','')),
    bic=p.bic,bank_name=p.bank_name,logo_data=p.logo_data,store_description=p.store_description,
    company=coalesce(c.company,'{}')||jsonb_build_object('logo',p.logo_data,'legal_name',c.legal_name,'kvk',c.kvk_number,
      'vat',c.vat_number,'street',p.address_line1,'postal_code',p.postal_code,'city',p.city,'country',p.country,
      'email',coalesce(c.official_email,p.contact_email),'phone',p.contact_phone,'website',p.website,'iban',p.iban,'bank',p.bank_name),
    onboarding_state=case when c.onboarding_state='paused' then 'paused' else 'draft' end
    where id=c.id;
 elsif _event='invoicing' then
   insert into company_invoicing(organization_id) values(c.organization_id) on conflict do nothing;
   select * into strict setup from company_invoicing where organization_id=c.organization_id for update;
   if (_profile->>'next_number')::bigint<setup.next_number then raise exception 'لا يمكن إرجاع تسلسل الفواتير إلى الخلف'; end if;
   update company_invoicing set prefix=upper(trim(_profile->>'prefix')),next_number=(_profile->>'next_number')::bigint,
     accent=_profile->>'accent',template=_profile->>'template',vat_bps=(_profile->>'vat_bps')::int,
     thank_you=nullif(trim(_profile->>'thank_you'),''),updated_at=now() where organization_id=c.organization_id;
 elsif _event='supervisor' then
   if not has_org_role(c.organization_id,array['owner']::app_role[]) then raise exception 'إسناد المشرف من صلاحية المشرف العام'; end if;
   new_supervisor:=nullif(_profile->>'user_id','')::uuid;
   if new_supervisor is not null and not exists(
     select from organization_members u left join member_status s using(organization_id,user_id)
     where u.organization_id=c.organization_id and u.user_id=new_supervisor and u.role='admin' and not coalesce(s.disabled,false))
     then raise exception 'يجب اختيار مشرف نشط في الشركة'; end if;
   update sales_channels set supervisor_id=new_supervisor where id=c.id;
 elsif _event in ('review','activate') then
   if c.status not in ('connected','paused') or c.last_order_sync_at is null or c.retailer_synced_at is null then raise exception 'أكمل الربط والسحب أولاً'; end if;
   if coalesce(c.kvk_number,'')!~'^[0-9]{8}$' or upper(coalesce(c.vat_number,''))!~'^(NL[0-9]{9}B[0-9]{2}|BE[01][0-9]{9})$'
      or coalesce(c.contact_email,'')!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      or exists(select from unnest(array[c.store_name,c.legal_name,c.address_line1,c.city,c.country,c.postal_code,
        c.contact_phone,c.returns_address,c.logo_data,c.iban,c.bank_name]) x where nullif(trim(x),'') is null)
     then raise exception 'أكمل بيانات الفواتير والشحن أولاً'; end if;
   if _event='activate' and c.onboarding_state<>'review' then raise exception 'راجع البيانات قبل التفعيل'; end if;
   update sales_channels set onboarding_state=case when _event='activate' then 'active' else 'review' end,
      status=case when _event='activate' then 'connected' else status end,
      active=case when _event='activate' then true else active end where id=c.id;
 elsif _event='pause' and c.status='connected' then
   if c.sync_status='running' and c.sync_locked_until>now() then raise exception 'انتظر اكتمال القراءة الجارية قبل الإيقاف'; end if;
   update sales_channels set onboarding_state='paused',active=false,status='paused',auto_sync_enabled=false where id=c.id;
 else raise exception 'إجراء غير متاح'; end if;
 update sales_channels set setup_version=setup_version+1,updated_at=now() where id=c.id;
 insert into store_activity(organization_id,channel_id,event) values(c.organization_id,c.id,_event);
 insert into audit_log(entity,entity_id,action,user_id,organization_id) values('sales_channels',c.id::text,_event,auth.uid(),c.organization_id);
end $$;
revoke all on function public.save_store_setup(uuid,text,jsonb) from public,anon;
grant execute on function public.save_store_setup(uuid,text,jsonb) to authenticated;


create or replace function public.set_channel_auto_sync(_channel_id uuid,_enabled boolean,_interval_minutes integer)
returns void language plpgsql security definer set search_path=public as $$
declare c sales_channels;
begin
 if _interval_minutes is distinct from 1 then raise exception 'الفحص كل دقيقة'; end if;
 update sales_channels set auto_sync_enabled=_enabled,sync_interval_minutes=1,
   next_sync_at=case when _enabled then now() else null end,sync_failures=0,updated_at=now()
 where id=_channel_id and status='connected' and active and provider='bol' and not is_demo
   and section_allowed(organization_id,'القنوات') and has_org_role(organization_id,array['admin']::app_role[])
 returning * into c;
 if not found then raise exception 'غير مسموح'; end if;
 insert into store_activity(organization_id,channel_id,event)
 values(c.organization_id,c.id,case when _enabled then 'sync_start' else 'sync_stop' end);
end $$;
