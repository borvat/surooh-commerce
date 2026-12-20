-- The book currency is always EUR. This optional, dated rate is only for
-- a secondary display on sales reports. It never rewrites prices or invoices.
alter table public.platform_settings
 add column reporting_rate numeric(14,6),
 add column rate_date date,add column last_inventory_export timestamptz;
alter table public.seller_documents add column document_language text not null default 'ar';
create function public.stamp_document_language() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 new.document_language:=coalesce(
   (select document_language from seller_documents where id=new.original_id and organization_id=new.organization_id),
   (select language from platform_settings where organization_id=new.organization_id and language in ('ar','nl','en')),'ar');
 return new;
end $$;
revoke all on function public.stamp_document_language() from public,anon,authenticated;
create trigger stamp_document before insert on public.seller_documents for each row execute function public.stamp_document_language();

-- Members can see their display preferences, including when unable to
-- administer the company. No access to other settings or other companies.
create view public.display_preferences with (security_barrier=true) as
 select organization_id,language,currency,reporting_rate,rate_date,notifications
 from platform_settings where is_org_member(organization_id);
revoke all on public.display_preferences from public,anon;
grant select on public.display_preferences to authenticated;

create function public.save_preferences(_org uuid,_data jsonb) returns timestamptz
language plpgsql security definer set search_path=public as $$
declare prev platform_settings; updated platform_settings; stamp timestamptz:=(_data->>'revision')::timestamptz;
 lang text:=_data->>'language'; money text:=_data->>'currency'; rate numeric(14,6):=(_data->>'rate')::numeric;
 on_date date:=(_data->>'date')::date; alerts boolean:=(_data->>'notifications')::boolean;
 backups boolean:=(_data->>'backups')::boolean;
begin
 if not section_allowed(_org,'الإعدادات') or not has_org_role(_org,array['admin']::app_role[]) then raise exception 'غير مسموح'; end if;
 perform 1 from organizations where id=_org for update;
 select * into prev from platform_settings where organization_id=_org for update;
 if prev.updated_at is distinct from stamp then raise exception 'تغيّرت الإعدادات. حدّث الصفحة قبل الحفظ'; end if;
 if lang is null or lang not in ('ar','en','nl') or money is null or money not in ('EUR','USD','GBP','SAR','AED')
   or alerts is null or backups is null then raise exception 'الخيارات غير صالحة'; end if;
 if money='EUR' then rate:=null; on_date:=null;
 elsif rate is null or rate<=0 or rate>=1000000 or on_date is null or not isfinite(on_date)
  or on_date>(now() at time zone 'Europe/Amsterdam')::date then raise exception 'أدخل سعر صرف موجبًا وتاريخًا صحيحًا'; end if;
 if backups<>coalesce(prev.backup_enabled,true) and not has_org_role(_org,array['owner']::app_role[]) then raise exception 'النسخ للمشرف العام فقط'; end if;
 insert into platform_settings(organization_id,language,currency,reporting_rate,rate_date,notifications,backup_enabled,updated_at)
 values (_org,lang,money,rate,on_date,alerts,backups,clock_timestamp())
 on conflict(organization_id) do update set language=lang,currency=money,reporting_rate=rate,rate_date=on_date,
 notifications=alerts,backup_enabled=backups,updated_at=excluded.updated_at returning * into updated;
 insert into audit_log(entity,entity_id,action,user_id,organization_id,old_data,new_data)
  values('platform_settings',_org::text,'preferences',auth.uid(),_org,to_jsonb(prev),to_jsonb(updated));
 return updated.updated_at;
end $$;

-- A single consistent logical snapshot for inventory recovery. Explicit
-- table list. No employee credentials, private messages or customer records.
-- Full database restore is a separate operator procedure, never a UI action.
create function public.inventory_snapshot(_org uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare payload jsonb; stamp timestamptz:=clock_timestamp();
begin
 if not has_org_role(_org,array['owner']::app_role[]) or not section_allowed(_org,'الإعدادات') then
   raise exception 'تصدير النسخة للمشرف العام فقط'; end if;
 perform 1 from organizations where id=_org for update;
 if exists(select from platform_settings where organization_id=_org and not backup_enabled) then raise exception 'نسخ المخزون متوقف'; end if;
 select jsonb_build_object(
   'format','inventory/1','organization_id',_org,'exported_at',stamp,
   'warehouses',array(select to_jsonb(w) from warehouses w where w.organization_id=_org order by w.id),
   'locations',array(select to_jsonb(l) from warehouse_locations l where l.organization_id=_org order by l.id),
   'mothers',array(select to_jsonb(m) from mother_products m where m.organization_id=_org order by m.id),
   'offers',array(select to_jsonb(c) from mother_child_offers c where c.organization_id=_org order by c.id),
   'bundles',array(select to_jsonb(b) from mother_composite_lines b where b.organization_id=_org order by b.composite_mother_id,b.component_mother_id),
   'recipes',array(select to_jsonb(r) from mother_recipe_lines r join mother_child_offers c on c.id=r.child_offer_id
      join mother_products m on m.id=r.mother_id where m.organization_id=_org and c.organization_id=_org order by r.child_offer_id,r.mother_id),
   'counts',array(select to_jsonb(a) from warehouse_counts a where a.organization_id=_org order by a.id),
   'ledger',array(select to_jsonb(s) from mother_stock_ledger s where s.organization_id=_org order by s.id)
 ) into payload;
 insert into platform_settings(organization_id,last_inventory_export) values(_org,stamp)
   on conflict(organization_id) do update set last_inventory_export=stamp;
 insert into audit_log(entity,entity_id,action,user_id,organization_id,new_data)
  values('platform_settings',_org::text,'inventory_snapshot',auth.uid(),_org,jsonb_build_object('at',stamp,'records',jsonb_array_length(payload->'mothers')));
 return payload;
end $$;
revoke all on function public.save_preferences(uuid,jsonb),public.inventory_snapshot(uuid) from public,anon;
grant execute on function public.save_preferences(uuid,jsonb),public.inventory_snapshot(uuid) to authenticated;
