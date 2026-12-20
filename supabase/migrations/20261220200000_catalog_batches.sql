-- Group status changes, confirm transfers, and reconcile a detached child
-- without ever changing the original, immutable sale or its snapshot.
create table public.commerce_requests(
 organization_id uuid not null references public.organizations,
 actor uuid not null, action text not null, request_id uuid not null,
 result uuid, created_at timestamptz not null default now(),
 primary key (organization_id,actor,action,request_id)
);
alter table public.commerce_requests enable row level security;
revoke all on public.commerce_requests from public,authenticated,anon;

create function public.commerce_receipt(_org uuid,_action text,_request uuid,_result uuid default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare previous uuid;
begin
 if _request is null then return _result; end if;
 insert into commerce_requests(organization_id,actor,action,request_id,result)
  values(_org,auth.uid(),_action,_request,_result)
 on conflict (organization_id,actor,action,request_id) do update
   set result=coalesce(commerce_requests.result,excluded.result)
 returning result into previous;
 return previous;
end $$;
revoke all on function public.commerce_receipt(uuid,text,uuid,uuid) from public,anon,authenticated;

create function public.catalog_batch(_org uuid,_ids uuid[],_status text)
returns integer language plpgsql security definer set search_path=public as $$
declare m mother_products; n int:=0;
begin
 if coalesce(cardinality(_ids),0) not between 1 and 500 or coalesce(_status,'') not in ('active','paused') then
    raise exception 'حدّد من 1 إلى 500 منتج وحالة صالحة'; end if;
 if not section_allowed(_org,'المنتجات') or not has_org_role(_org,array['admin','ops']::app_role[]) then
    raise exception 'غير مسموح'; end if;
 for m in select * from mother_products where organization_id=_org and id=any(_ids) and status<>'retired' order by id for update loop
   if m.status<>_status then
    update mother_products set status=_status,active=_status='active',updated_at=now() where id=m.id;
    insert into mother_activity(organization_id,mother_id,event,detail,actor_id)
     values(_org,m.id,'status',_status,auth.uid());
   end if;
   n:=n+1;
 end loop;
 if n<>cardinality(_ids) then raise exception 'تغيرت المنتجات المحددة، حدّث القائمة'; end if;
 return n;
end $$;

alter function public.catalog_action(uuid,text,jsonb) rename to apply_catalog_change;
revoke all on function public.apply_catalog_change(uuid,text,jsonb) from public,anon,authenticated;
create function public.catalog_action(_org uuid,_action text,_data jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare
 rid uuid:=(_data->>'request_id')::uuid; target uuid:=(_data->>'id')::uuid;
 result uuid; m mother_products; old_m mother_products; c mother_child_offers; corrected int:=coalesce((_data->>'correction')::int,0);
 reason text:=nullif(trim(_data->>'reason'),''); removed uuid; link record;
begin
 if not section_allowed(_org,'المنتجات') or not has_org_role(_org,array['admin','ops']::app_role[]) then
  raise exception 'لا تملك صلاحية تعديل المنتجات'; end if;
 result:=commerce_receipt(_org,'catalog.'||_action,rid);
 if result is not null then return result; end if;
 perform 1 from mother_products where organization_id=_org and id in
   (target,(_data->>'from_id')::uuid,(_data->>'component_id')::uuid) order by id for update;
 if _action<>'create' then
   select * into strict m from mother_products where organization_id=_org and id=target and status<>'retired';
 end if;
 if _action='edit' then
   -- Omitted fields keep their previous values; an explicit null clears one.
   _data:=jsonb_build_object('sku',m.sku,'name',m.name,'base_price_cents',m.base_price_cents,
    'warehouse_location',m.warehouse_location,'color',m.color,'size_label',m.size_label,'brand',m.brand,
    'category',m.category,'shipping_cents',m.shipping_cents,'commission_cents',m.commission_cents,'weight_grams',m.weight_grams)||_data;
 end if;
 if _action='link' and _data->>'child_id' is not null then
   select * into strict old_m from mother_products where id=(_data->>'from_id')::uuid and organization_id=_org and status<>'retired';
   if old_m.id<>target and old_m.on_hand>0 and not exists(
      select from mother_child_offers where mother_id=old_m.id and id<>(_data->>'child_id')::uuid)
     and coalesce((_data->>'keep_history')::boolean,false)=false then
      raise exception 'أكّد حفظ الرصيد السابق في السجل دون إضافته إلى الأم الجديدة'; end if;
 end if;
 if _action='detach' and corrected<>0 then
    if corrected<0 or reason is null or not has_org_role(_org,array['admin']::app_role[]) or m.kind<>'standard' then
      raise exception 'تصحيح النقص يتطلب سبباً وموافقة مشرف'; end if;
    if m.on_hand=0 and (m.supplier_id is null or m.purchase_price_cents is null) then
      raise exception 'اربط التاجر وسعر الشراء أولاً'; end if;
 end if;
 if _action='unbundle_part' then
   if m.kind<>'composite' or (select count(*) from mother_composite_lines where composite_mother_id=m.id)<=1 then
     raise exception 'احتفظ بمكوّن واحد على الأقل'; end if;
   delete from mother_composite_lines where organization_id=_org and composite_mother_id=m.id
    and component_mother_id=(_data->>'component_id')::uuid returning component_mother_id into strict removed;
   for link in select id from mother_child_offers where mother_id=m.id order by id for update loop
    perform refresh_child_recipe(link.id);
   end loop;
   update mother_products set updated_at=now() where id=m.id;
   insert into mother_activity(organization_id,mother_id,event,detail,actor_id)
    values(_org,m.id,'unbundle_part',(select platform_code from mother_products where id=removed),auth.uid());
   result:=m.id;
 else
   result:=apply_catalog_change(_org,_action,_data);
 end if;
 if _action='edit' and not _data?'image_url' then
    update mother_products set image_url=m.image_url where id=m.id;
 end if;
 if _action='detach' and corrected>0 then
    select * into strict c from mother_child_offers where id=(_data->>'child_id')::uuid and organization_id=_org;
    update mother_products set on_hand=on_hand+corrected,seed_transaction=null,stock_pending=false,updated_at=now() where id=m.id returning * into m;
    insert into mother_stock_ledger(organization_id,mother_id,child_offer_id,event,delta_on_hand,on_hand_after,reserved_after,reason)
     values(_org,m.id,c.id,'correction',corrected,m.on_hand,m.reserved,reason);
    insert into mother_activity(organization_id,mother_id,child_offer_id,event,detail,actor_id)
     values(_org,m.id,c.id,'correction',corrected||' • '||reason,auth.uid());
 end if;
 return commerce_receipt(_org,'catalog.'||_action,rid,result);
end $$;
revoke all on function public.catalog_action(uuid,text,jsonb), public.catalog_batch(uuid,uuid[],text) from public,anon;
grant execute on function public.catalog_action(uuid,text,jsonb), public.catalog_batch(uuid,uuid[],text) to authenticated;

