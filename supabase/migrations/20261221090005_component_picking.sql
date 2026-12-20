-- Component picking is a record of operator progress only. Sale reservations,
-- shipment and stock changes continue to come from the inventory ledger.
revoke update on public.pick_list_lines, public.pick_lists from public,anon,authenticated;
create policy component_line_starts_empty on public.pick_list_lines as restrictive for insert to authenticated
 with check (public.section_allowed(organization_id,'المستودع')
  and quantity_picked=0 and quantity_packed=0 and scan_verified_at is null
  and exists(select from public.pick_lists p where p.id=pick_list_id
    and p.organization_id=pick_list_lines.organization_id and p.status='open')
  and exists(select from public.components c where c.id=component_id and c.organization_id=pick_list_lines.organization_id));
create policy component_list_starts_open on public.pick_lists as restrictive for insert to authenticated
 with check (public.section_allowed(organization_id,'المستودع') and status='open'
  and exists(select from public.warehouses w where w.id=warehouse_id and w.organization_id=pick_lists.organization_id));

create function public.scan_pick_item(_org uuid,_line uuid,_mode text,_code text,_expected int,_request uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 p public.pick_lists; l public.pick_list_lines; matched uuid;
 command text:='component.'||_mode; previous uuid; next_status public.pick_status;
begin
 if auth.uid() is null or not public.can_operate(_org) or not public.section_allowed(_org,'المستودع')
    or not public.section_allowed(_org,'الطلبات') then raise exception 'غير مسموح'; end if;
 if coalesce(_mode,'') not in ('pick','pack') or _request is null or _expected is null or
     coalesce(length(trim(_code)),0) not between 1 and 200 then raise exception 'تحقّق من رمز المسح'; end if;
 select b.* into p from public.pick_lists b join public.pick_list_lines i
    on i.pick_list_id=b.id and i.organization_id=b.organization_id
    join public.warehouses w on w.id=b.warehouse_id and w.organization_id=b.organization_id and w.active
    where i.id=_line and b.organization_id=_org and (b.assigned_to is null or b.assigned_to=auth.uid())
    for update of b;
 if not found then raise exception 'قائمة الالتقاط غير متاحة'; end if;
 previous:=public.commerce_receipt(_org,command,_request);
 if previous is not null then
   if previous<>_line then raise exception 'طلب المسح مرتبط بسطر آخر'; end if;
   return previous;
 end if;
 if p.status in ('cancelled','packed') then raise exception 'اكتملت القائمة أو أُلغيت'; end if;
 select * into strict l from public.pick_list_lines where id=_line and organization_id=_org and pick_list_id=p.id for update;
 -- No choice by arbitrary first match when a SKU is another component's barcode.
 select c.id into matched from public.components c where c.organization_id=_org and c.id=l.component_id
   and c.active and c.archived_at is null and trim(_code) in (c.sku,c.barcode)
   and not exists(select from public.pick_list_lines a join public.components b on b.id=a.component_id and b.organization_id=a.organization_id
     where a.pick_list_id=p.id and a.organization_id=_org and b.id<>c.id and trim(_code) in (b.sku,b.barcode))
   for share of c;
 if matched is null then raise exception 'الرمز غير مطابق أو مرتبط بأكثر من مكوّن'; end if;
 if _mode='pick' then
   if l.quantity_picked<>_expected or l.quantity_picked>=l.quantity_required then
     raise exception 'تغيّر عدد القطع الملتقطة، راجع السطر'; end if;
   l.quantity_picked:=l.quantity_picked+1;
 else
   if l.quantity_packed<>_expected or l.quantity_packed>=l.quantity_picked then
     raise exception 'تحقّق من عدد القطع الملتقطة قبل التغليف'; end if;
   l.quantity_packed:=l.quantity_packed+1;
 end if;
 update public.pick_list_lines set quantity_picked=l.quantity_picked,quantity_packed=l.quantity_packed,
   scan_verified_at=clock_timestamp() where id=l.id and organization_id=_org;
 select case
   when bool_and(quantity_packed=quantity_required) then 'packed'
   when bool_or(quantity_packed>0) then 'packing'
   when bool_and(quantity_picked=quantity_required) then 'picked'
   else 'picking' end::public.pick_status
   into next_status from public.pick_list_lines where pick_list_id=p.id and organization_id=_org;
 update public.pick_lists set status=next_status,updated_at=clock_timestamp() where id=p.id and organization_id=_org;
 insert into public.audit_log(organization_id,user_id,entity,entity_id,action)
   values(_org,auth.uid(),'pick_list_line',l.id::text,command);
 return public.commerce_receipt(_org,command,_request,l.id);
end $$;
revoke all on function public.scan_pick_item(uuid,uuid,text,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.scan_pick_item(uuid,uuid,text,text,integer,uuid) to authenticated;
