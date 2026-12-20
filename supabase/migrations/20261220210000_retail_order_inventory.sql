-- Incoming orders are observations. A failed projection never replaces a
-- recorded balance. Old orders predate the opening stock and cannot be
-- charged twice when the retailer history is imported again.
alter table public.sales_channels add column inventory_from timestamptz not null default now();
alter table public.bol_readonly_records add column inventory_status text
 check(inventory_status in ('archived','review','external','applied','cancelled')),
 add column inventory_note text;
alter table public.order_workflow_lines add column cancelled_units int not null default 0
 check(cancelled_units between 0 and order_qty);
alter table public.order_workflow add constraint reserved_order_reference
 check(channel<>'manual' or lower(order_ref) not like 'bol:%') not valid;

-- Only the ledger API may originate new reservations. Keep the existing
-- transition function available to settle older reservations.
revoke insert,update,delete on public.mother_reservations, public.mother_stock_ledger,public.bol_readonly_records from authenticated,anon;
revoke all on function public.mother_reserve(uuid,text,text,integer,text) from public,anon,authenticated;

create function public.project_retail_order(_r public.bol_readonly_records)
returns text language plpgsql security definer set search_path=public as $$
declare
 ch sales_channels; ref text:='bol:'||_r.channel_id||':'||_r.external_id;
 ord order_workflow; l order_workflow_lines; parent mother_products; kid mother_child_offers;
 item jsonb; code text; offer text; method text; item_id text; new_line uuid;
 total int; cancelled int; shipped int; held int; amt int; seen text[]:='{}';
 cancelled_order boolean:=_r.status='CANCELLED'; all_external boolean:=true;
begin
 select * into strict ch from sales_channels where id=_r.channel_id and organization_id=_r.organization_id
   and provider='bol' and not is_demo;
 select * into ord from order_workflow where organization_id=ch.organization_id and order_ref=ref for update;
 if ord.id is null then
   if _r.occurred_at is null then raise exception 'تاريخ الطلب غير متاح'; end if;
   if _r.occurred_at<ch.inventory_from then return 'archived'; end if;
   if cancelled_order then return 'cancelled'; end if;
   if exists(select from mother_reservations where organization_id=ch.organization_id and external_order_ref in (ref,_r.external_id))
     then raise exception 'حجز سابق مرتبط بالطلب، راجع السجل'; end if;
 elsif ord.channel_id is distinct from ch.id then raise exception 'مرجع مستخدم من قبل'; end if;
 if cancelled_order then
   for l in select * from order_workflow_lines where workflow_id=ord.id order by id for update loop
     if l.units_shipped<>0 then raise exception 'لا يمكن إلغاء بنود مشحونة دون فحص'; end if;
     perform set_sale_units(l.id,0,0,0);
     update order_workflow_lines set cancelled_units=order_qty where id=l.id;
   end loop;
   update order_workflow set stage='cancelled',updated_at=now() where id=ord.id;
   return 'cancelled';
 end if;
 if coalesce(_r.status,'') not in ('OPEN','SHIPPED') then raise exception 'حالة غير معلومة'; end if;
 if ord.stage='cancelled' then raise exception 'طلب ملغى سابقاً، تحقّق من تسلسل التحديث'; end if;
 if coalesce(jsonb_array_length(_r.raw->'orderItems'),0)=0 then raise exception 'تفاصيل الطلب غير مكتملة'; end if;

 for item in select value from jsonb_array_elements(_r.raw->'orderItems') order by value->>'orderItemId' loop
   code:=coalesce(item#>>'{product,ean}',item->>'ean');
   offer:=nullif(item#>>'{offer,offerId}','');
   method:=upper(coalesce(item#>>'{fulfilment,method}',item->>'fulfilmentMethod',''));
   if method in ('FBB','LVB') then continue; end if;
   if method<>'FBR' then raise exception 'لا توجد طريقة تنفيذ مؤكدة'; end if;
   all_external:=false;
   item_id:=nullif(item->>'orderItemId','');
   if item_id is null or item_id=any(seen) then raise exception 'معرّف بند غائب أو مكرر'; end if;
   seen:=array_append(seen,item_id);
   total:=(item->>'quantity')::int;
   cancelled:=coalesce((item->>'quantityCancelled')::int,0);
   shipped:=coalesce((item->>'quantityShipped')::int,case when _r.status='SHIPPED' then total-cancelled else 0 end);
   held:=total-cancelled-shipped;
   if total is null or total<1 or least(held,cancelled,shipped)<0 or (_r.status='SHIPPED' and held>0) then
    raise exception 'الكمية المشحونة أو الملغاة غير متوافقة'; end if;
   select * into l from order_workflow_lines where workflow_id=ord.id and line_ref=item_id for update;
   if l.id is null then
     if total=cancelled then continue; end if;
     begin
       select * into strict kid from mother_child_offers where organization_id=ch.organization_id and channel_id=ch.id
        and mapping_status='CONFIRMED' and fulfillment='FBR' and mother_id is not null
        and case when offer is not null then bol_offer_id=offer and (code is null or ean=code) else ean=code end;
     exception when no_data_found or too_many_rows then
       raise exception 'لم يتحدد عرض واحد للبند % في الحساب',item_id;
     end;
     select * into strict parent from mother_products where id=kid.mother_id and organization_id=ch.organization_id;
     if parent.stock_pending or parent.created_at>_r.occurred_at then raise exception 'تحقّق من الرصيد الافتتاحي قبل الحجز'; end if;
     if ord.id is null then
       insert into order_workflow(organization_id,order_ref,store_name,channel,channel_id,amount_cents,created_at)
        values(ch.organization_id,ref,coalesce(ch.store_name,ch.name),'bol',ch.id,coalesce(_r.amount_cents,0),_r.occurred_at)
        returning * into ord;
     end if;
     amt:=coalesce(round((item->>'totalPrice')::numeric*100)::int,round((item->>'unitPrice')::numeric*100)::int*total,0);
     new_line:=capture_sale_line(ord.id,kid.mother_id,kid.id,amt,total,1,item_id);
     select * into strict l from order_workflow_lines where id=new_line;
   elsif l.order_qty<>total or cancelled<l.cancelled_units or shipped<l.units_shipped then
     raise exception 'تعديل سابق يحتاج مطابقة الكميات';
   end if;
   perform set_sale_units(l.id,held,shipped,l.units_returned);
   if l.cancelled_units<>cancelled then update order_workflow_lines set cancelled_units=cancelled where id=l.id; end if;
 end loop;
 if exists(select from order_workflow_lines where workflow_id=ord.id and not(line_ref=any(seen))) then
   raise exception 'القراءة الأخيرة تفتقد بنوداً سابقة';
 end if;
 if all_external then return 'external'; end if;
 if ord.id is null then return 'cancelled'; end if;
 update order_workflow set amount_cents=coalesce(_r.amount_cents,amount_cents),
    stage=case when stage in ('returned','delivered') then stage
      when _r.status='SHIPPED' then 'shipped' else 'new' end,updated_at=now() where id=ord.id;
 return 'applied';
end $$;

create function public.retail_order_received() returns trigger language plpgsql security definer set search_path=public as $$
declare outcome text; detail text;
begin
 if new.kind<>'order' then return null; end if;
 if tg_op='UPDATE' and old.inventory_status in ('applied','external','archived','cancelled')
   and (old.status,old.occurred_at,old.amount_cents,old.raw) is not distinct from
       (new.status,new.occurred_at,new.amount_cents,new.raw) then return null; end if;
 begin
  outcome:=project_retail_order(new);
 exception when others then
  outcome:='review';
  detail:=case when sqlstate='P0001' then left(sqlerrm,180) else 'تعذّر تسجيل الحركة · '||sqlstate end;
 end;
 if (new.inventory_status,new.inventory_note) is distinct from (outcome,detail) then
  update bol_readonly_records set inventory_status=outcome,inventory_note=detail where id=new.id;
 end if;
 return null;
end $$;
create trigger project_incoming after insert or update of status,raw,amount_cents,occurred_at on public.bol_readonly_records
 for each row execute function public.retail_order_received();
revoke all on function public.project_retail_order(public.bol_readonly_records),public.retail_order_received()
 from public,anon,authenticated,service_role;

create function public.retry_retail_reservation(_org uuid,_record uuid)
returns void language plpgsql security definer set search_path=public as $$
declare r bol_readonly_records; outcome text;
begin
 if not section_allowed(_org,'الطلبات') or not has_org_role(_org,array['admin']::app_role[]) then raise exception 'غير مسموح'; end if;
 select * into strict r from bol_readonly_records where organization_id=_org and id=_record and kind='order' and inventory_status='review' for update;
 outcome:=project_retail_order(r);
 update bol_readonly_records set inventory_status=outcome,inventory_note=null where id=r.id;
 insert into audit_log(entity,entity_id,action,user_id,organization_id)
    values('bol_readonly_records',r.id::text,'retry_inventory',auth.uid(),_org);
end $$;

-- Tracking and the internal packing document belong to the warehouse.
-- This function has no access to retailer tokens and cannot confirm online.
create function public.shipping_details(_org uuid,_order uuid,_options jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare o order_workflow; tracking text:=nullif(trim(_options->>'tracking_code'),''); pkg text:=_options->>'package_type';
begin
 if not section_allowed(_org,'الطلبات') or not can_operate(_org) then raise exception 'غير مسموح'; end if;
 select * into strict o from order_workflow where organization_id=_org and id=_order for update;
 if o.stage in ('cancelled','returned','delivered') then raise exception 'الطلب مغلق'; end if;
 if _options?'tracking_code' and (o.channel_id is not null or tracking is null) then raise exception 'أدخل كود تتبع لطلب يدوي'; end if;
 if pkg is not null and pkg not in ('pakket','brievenbus') then raise exception 'نوع تغليف غير صالح'; end if;
 update order_workflow set tracking_code=coalesce(tracking,tracking_code),
  tracking_state=case when tracking is not null and stage='shipped' then 'in_transit' else tracking_state end,
  package_type=coalesce(pkg,package_type),label_source=case when pkg is not null then coalesce(label_source,'own') else label_source end,
  updated_at=now() where id=o.id;
 insert into audit_log(entity,entity_id,action,new_data,user_id,organization_id)
   values('order_workflow',o.id::text,'shipping_details',_options,auth.uid(),_org);
end $$;
revoke all on function public.shipping_details(uuid,uuid,jsonb), public.retry_retail_reservation(uuid,uuid) from public,anon;
grant execute on function public.shipping_details(uuid,uuid,jsonb), public.retry_retail_reservation(uuid,uuid) to authenticated;

