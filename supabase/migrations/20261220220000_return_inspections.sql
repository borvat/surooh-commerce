-- A retailer return is only an announcement. Never add anything to stock
-- until the warehouse inspects this particular unit and its sale recipe.
create table public.return_inspections(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations,
 record_id uuid not null references public.bol_readonly_records,
 return_item text not null,
 workflow_line_id uuid not null references public.order_workflow_lines,
 outcome text not null check(outcome in ('restock','dispose')),
 quantity int not null check(quantity>0),
 actor uuid not null default auth.uid(), created_at timestamptz not null default now(),
 unique(record_id,return_item)
);
alter table public.return_inspections enable row level security;
create policy read_inspection on public.return_inspections for select to authenticated
 using (section_allowed(organization_id,'الطلبات'));
revoke all on public.return_inspections from authenticated,anon;
grant select on public.return_inspections to authenticated;
grant select on public.return_inspections to service_role;
create index inspections_by_line on public.return_inspections(workflow_line_id);

create function public.inspect_retail_return(_record uuid,_item text,_outcome text) returns uuid
 language plpgsql security definer set search_path=public as $$
declare r bol_readonly_records; ret jsonb; sale bol_readonly_records; o order_workflow; l order_workflow_lines;
 prior return_inspections; ref text; item_ref text; units int; already int; checked_id uuid;
begin
 select * into strict r from bol_readonly_records where id=_record and kind='return' for update;
 if not section_allowed(r.organization_id,'الطلبات') or not can_operate(r.organization_id)
   then raise exception 'غير مسموح بفحص المرتجعات'; end if;
 select * into prior from return_inspections where record_id=r.id and return_item=_item;
 if found then
   if prior.outcome is distinct from _outcome then raise exception 'سبق فحص المرتجع بنتيجة مختلفة'; end if;
   return prior.id;
 end if;
 select value into strict ret from jsonb_array_elements(r.raw->'returnItems')
  where coalesce(value->>'rmaId',value->>'returnItemId')=_item;
 ref:=coalesce(ret->>'orderId',r.raw->>'orderId');
 units:=coalesce((ret->>'expectedQuantity')::int,(ret->>'quantity')::int);
 if upper(coalesce(ret->>'fulfilmentMethod',ret#>>'{fulfilment,method}',r.raw->>'fulfilmentMethod','')) in ('FBB','LVB')
   then raise exception 'المرتجع في عهدة المنصة'; end if;
 select * into sale from bol_readonly_records where organization_id=r.organization_id and channel_id=r.channel_id and kind='order' and external_id=ref;
 if not found or sale.inventory_status is distinct from 'applied' then raise exception 'لا يوجد خصم مستودع مؤكد لهذا الطلب'; end if;
 begin
   select value->>'orderItemId' into strict item_ref from jsonb_array_elements(sale.raw->'orderItems')
    where case when ret->>'orderItemId' is not null then value->>'orderItemId'=ret->>'orderItemId'
      else coalesce(value#>>'{product,ean}',value->>'ean')=coalesce(ret->>'ean',ret#>>'{product,ean}') end;
   select * into strict o from order_workflow where organization_id=r.organization_id and channel_id=r.channel_id
      and order_ref='bol:'||r.channel_id||':'||ref for update;
   select * into strict l from order_workflow_lines where workflow_id=o.id and line_ref=item_ref and organization_id=r.organization_id for update;
 exception when no_data_found or too_many_rows then raise exception 'تحتاج مطابقة بند المرتجع مع الطلب'; end;
 select coalesce(sum(quantity),0) into already from return_inspections where workflow_line_id=l.id;
 if units is null or units<1 or units+already>l.units_shipped then raise exception 'الكمية تتجاوز المشحون بعد المرتجعات'; end if;
 insert into return_inspections(organization_id,record_id,return_item,workflow_line_id,outcome,quantity)
 values(r.organization_id,r.id,_item,l.id,_outcome,units) returning id into checked_id;
 if _outcome='restock' then perform set_sale_units(l.id,l.units_held,l.units_shipped,l.units_returned+units); end if;
 insert into audit_log(entity,entity_id,action,new_data,user_id,organization_id)
  values('return_inspections',checked_id::text,_outcome,jsonb_build_object('ref',ref,'units',units),auth.uid(),r.organization_id);
 return checked_id;
end $$;
revoke all on function public.inspect_retail_return(uuid,text,text) from public,anon;
grant execute on function public.inspect_retail_return(uuid,text,text) to authenticated;

