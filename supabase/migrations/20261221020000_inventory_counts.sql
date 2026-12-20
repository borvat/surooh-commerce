-- Physical count is on_hand, including reserved units. Count observations
-- never silently change stock. Keep pre-existing count history as history.
alter table public.warehouse_counts
 add column state text not null default 'historical' check(state in ('historical','pending','matched','applied','rejected')),
 add column reviewed_by uuid, add column reviewed_at timestamptz, add column reason text,
 add column stock_version timestamptz;
create unique index pending_count_per_mother on public.warehouse_counts(organization_id,mother_id) where state='pending';
alter table public.warehouse_locations add column zone text,add column rack text,add column cold boolean not null default false;
alter table public.mother_products add column warehouse_location_id uuid references public.warehouse_locations;
-- Keep an ambiguous legacy location visible until a human chooses the bin.
with known as (
 select organization_id,code,min(id::text)::uuid as id from public.warehouse_locations
 where active group by organization_id,code having count(*)=1
) update public.mother_products m set warehouse_location_id=k.id from known k
 where k.code=m.warehouse_location and m.organization_id=k.organization_id and m.kind='standard';
revoke insert,update,delete on public.warehouse_counts,public.warehouse_locations from authenticated,anon;

create function public.check_product_location() returns trigger language plpgsql security definer set search_path=public as $$
declare loc warehouse_locations;
begin
 if new.kind='composite' then new.warehouse_location:=null; new.warehouse_location_id:=null; return new; end if;
 if tg_op='UPDATE' and new.warehouse_location_id is not distinct from old.warehouse_location_id then
   if new.warehouse_location is distinct from old.warehouse_location then raise exception 'نقل الموقع يحتاج تأكيدًا في المستودع'; end if;
   return new;
 end if;
 if new.warehouse_location_id is not null then
   select * into strict loc from warehouse_locations where id=new.warehouse_location_id and organization_id=new.organization_id and active;
 elsif nullif(trim(new.warehouse_location),'') is not null then
   select * into strict loc from warehouse_locations where code=upper(trim(new.warehouse_location)) and organization_id=new.organization_id and active;
 else return new; end if;
 new.warehouse_location:=loc.code; new.warehouse_location_id:=loc.id;
 return new;
end $$;
create trigger validate_product_location before insert or update of warehouse_location_id,warehouse_location,kind
 on public.mother_products for each row execute function public.check_product_location();
revoke all on function public.check_product_location() from public,anon,authenticated;

create function public.inventory_action(_org uuid,_event text,_data jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare
 rid uuid:=(_data->>'request_id')::uuid; result uuid; wh uuid:=(_data->>'warehouse_id')::uuid;
 item uuid:=(_data->>'mother_id')::uuid; m mother_products; loc warehouse_locations; old_place text;
 x warehouse_counts; qty integer:=(_data->>'counted_qty')::integer; note text:=nullif(trim(_data->>'reason'),'');
 barcode text:=nullif(trim(_data->>'barcode'),''); label text:=upper(nullif(trim(_data->>'code'),''));
begin
 if rid is null or not section_allowed(_org,'المستودع') or not has_org_role(_org,array['admin','warehouse','ops']::app_role[])
   or (_event in ('approve','reject','warehouse') and not has_org_role(_org,array['admin']::app_role[])) then
   raise exception 'غير مسموح بهذه العملية'; end if;
 result:=commerce_receipt(_org,'warehouse.'||_event,rid);
 if result is not null then return result; end if;
 if _event='warehouse' then
   if label is null or nullif(trim(_data->>'name'),'') is null then raise exception 'حدد رمز المستودع واسمه'; end if;
   insert into warehouses(organization_id,name,code) values(_org,trim(_data->>'name'),label) returning id into result;
 elsif _event='location' then
   if label is null or not exists(select from warehouses where id=wh and organization_id=_org and active)
      then raise exception 'حدّد المستودع ورمز الموقع'; end if;
   insert into warehouse_locations(organization_id,warehouse_id,code,barcode,name,zone,rack,cold)
     values(_org,wh,label,coalesce(barcode,label),nullif(trim(_data->>'name'),''),upper(nullif(trim(_data->>'zone'),'')),
       upper(nullif(trim(_data->>'rack'),'')),coalesce((_data->>'cold')::boolean,false)) returning id into result;
 else
   if _event in ('approve','reject') then
     select * into strict x from warehouse_counts where id=(_data->>'count_id')::uuid and organization_id=_org for update;
     if x.state<>'pending' then raise exception 'سبق اتخاذ قرار الجرد'; end if;
     item:=x.mother_id;
   end if;
   select * into strict m from mother_products where id=item and organization_id=_org and status<>'retired' and kind='standard' for update;
   if _event in ('count','move') and ((_data->>'version')::timestamptz is distinct from m.updated_at or
     (_data->>'system_qty')::int is distinct from m.on_hand) then
      raise exception 'تغيّر الرصيد أو الموقع، حدّث السجل وأعد التحقق'; end if;
   if _event='move' then
     if _data->>'confirm' is distinct from 'true' then raise exception 'تأكيد نقل الموقع مطلوب'; end if;
     select l.* into strict loc from warehouse_locations l join warehouses w on l.warehouse_id=w.id and w.organization_id=_org
       where l.organization_id=_org and l.id=(_data->>'location_id')::uuid and l.active and w.active;
     if loc.id=m.warehouse_location_id then raise exception 'اختر موقعًا مختلفًا'; end if;
     old_place:=coalesce(m.warehouse_location,'دون موقع');
     update mother_products set warehouse_location_id=loc.id,warehouse_location=loc.code,updated_at=clock_timestamp() where id=item;
     insert into mother_activity(organization_id,mother_id,event,detail,actor_id)
       values(_org,item,'move',old_place||' ← '||loc.code,auth.uid());
     result:=item;
   elsif _event='count' then
     if qty is null or qty<0 or barcode is null or not (
      barcode=any(array_remove(array[m.platform_code,m.sku,m.internal_barcode],null)) or
      exists(select from mother_child_offers c where c.mother_id=m.id and c.organization_id=_org and c.ean=barcode))
       then raise exception 'تحقّق من رمز المنتج أو الكمية'; end if;
     if exists(select from warehouse_counts where organization_id=_org and mother_id=m.id and state='pending') then
       raise exception 'توجد قراءة قيد المراجعة لهذا المنتج'; end if;
     insert into warehouse_counts(organization_id,mother_id,barcode,location_code,counted_qty,system_qty,actor_id,state,stock_version,reason)
       values(_org,m.id,barcode,m.warehouse_location,qty,m.on_hand,auth.uid(),case when m.on_hand=qty then 'matched' else 'pending' end,m.updated_at,note)
       returning id into result;
     insert into mother_activity(organization_id,mother_id,event,detail,actor_id)
       values(_org,item,'count','الفعلي '||qty||' · النظام '||m.on_hand,auth.uid());
   elsif _event in ('approve','reject') then
     if note is null then raise exception 'اكتب سبب قرار الجرد'; end if;
     if _event='approve' then
       if x.stock_version is distinct from m.updated_at or m.on_hand<>x.system_qty or m.warehouse_location is distinct from x.location_code then
         raise exception 'تغيّر المخزون بعد العدّ. ارفض القراءة وأعد الجرد'; end if;
       if x.counted_qty<m.reserved then raise exception 'الكمية أقل من المحجوز للطلبات'; end if;
       if m.on_hand=0 and x.counted_qty>0 and (m.supplier_id is null or coalesce(m.purchase_price_cents,0)<=0) then
         raise exception 'يلزم ربط تاجر وسعر شراء قبل زيادة الرصيد من الصفر'; end if;
       update mother_products set on_hand=x.counted_qty,seed_transaction=null,stock_pending=false,updated_at=clock_timestamp()
        where id=m.id;
       insert into mother_stock_ledger(organization_id,mother_id,event,delta_on_hand,on_hand_after,reserved_after,reason)
        values(_org,m.id,'correction',x.variance,x.counted_qty,m.reserved,note);
     end if;
     update warehouse_counts set state=case when _event='approve' then 'applied' else 'rejected' end,
       reviewed_by=auth.uid(),reviewed_at=now(),reason=concat_ws(' · ',reason,note) where id=x.id;
     insert into mother_activity(organization_id,mother_id,event,detail,actor_id)
       values(_org,item,case when _event='approve' then 'correction' else 'rejected' end,x.system_qty||' ← '||x.counted_qty||' · '||note,auth.uid());
     result:=x.id;
   else raise exception 'إجراء غير متاح'; end if;
 end if;
 insert into audit_log(organization_id,user_id,entity,entity_id,action) values(_org,auth.uid(),'warehouse',result::text,_event);
 return commerce_receipt(_org,'warehouse.'||_event,rid,result);
end $$;
revoke all on function public.inventory_action(uuid,text,jsonb) from public,anon;
grant execute on function public.inventory_action(uuid,text,jsonb) to authenticated;
