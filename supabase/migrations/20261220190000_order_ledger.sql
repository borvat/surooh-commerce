-- Sales take a snapshot of the component recipe and costs at acceptance.
-- Stock movements are differences from the previous persisted line state.
-- All transitions run under locks in one transaction. No retailer writes.
revoke insert,update,delete on public.order_workflow,public.order_workflow_lines from authenticated,anon;
alter table public.order_workflow drop constraint if exists order_workflow_stage_check;
alter table public.order_workflow add constraint order_workflow_stage_check check (
 stage in ('new','preparing','confirmed','awaiting_shipment','shipped','delivered','cancelled','returned'));
alter table public.order_workflow
 add column if not exists channel_id uuid references public.sales_channels(id),
 add column if not exists request_data jsonb,
 add column if not exists return_outcome text check(return_outcome in ('restock','dispose')),
 add column if not exists created_by uuid default auth.uid();
alter table public.order_workflow_lines
 add column if not exists child_id uuid references public.mother_child_offers(id),
 add column if not exists line_ref text,
 add column if not exists stock_recipe jsonb,
 add column if not exists units_held integer not null default 0 check(units_held>=0),
 add column if not exists units_shipped integer not null default 0 check(units_shipped>=0),
 add column if not exists units_returned integer not null default 0 check(units_returned>=0),
 add column if not exists unit_cost_cents integer,
 add column if not exists unit_shipping_cents integer,
 add column if not exists unit_commission_cents integer;
create unique index order_line_ref on public.order_workflow_lines(workflow_id,line_ref);
alter table public.mother_stock_ledger add column workflow_line_id uuid references public.order_workflow_lines(id);
create index workflow_stock_history on public.mother_stock_ledger(workflow_line_id);

create function public.capture_sale_line(_order uuid,_mother uuid,_child uuid,_amount int,_qty int,_pack int,_ref text)
returns uuid language plpgsql security definer set search_path=public as $$
declare m mother_products; c mother_child_offers; o order_workflow; parts jsonb; line_id uuid; cost int; actual_pack integer;
begin
 select * into strict o from order_workflow where id=_order;
 select * into strict m from mother_products where id=_mother and organization_id=o.organization_id
   and status='active' and active for share;
 actual_pack:=coalesce(_pack,1);
 if _child is not null then
   select * into strict c from mother_child_offers where id=_child and mother_id=m.id
    and organization_id=o.organization_id and fulfillment='FBR' and mapping_status='CONFIRMED'
    and (not paused or o.channel_id is not null) for share;
   actual_pack:=c.pieces_from_mother;
 end if;
 if _qty<=0 or actual_pack<=0 or _amount<0 then raise exception 'كمية أو مبلغ غير صالح'; end if;
 with recipe as (
   select m.id as id,actual_pack as units where m.kind='standard'
   union all select component_mother_id,qty_per_unit*actual_pack from mother_composite_lines
      where composite_mother_id=m.id and organization_id=o.organization_id and m.kind='composite'
 )
 select jsonb_agg(jsonb_build_object('id',p.id,'sku',p.sku,'pieces',r.units,'name',p.name,'image',p.image_url,
         'location',p.warehouse_location,'color',p.color,'size',p.size_label) order by p.id),
    case when bool_and(p.purchase_price_cents is not null) then sum(p.purchase_price_cents*r.units) end
 into parts,cost from recipe r join mother_products p on r.id=p.id and p.organization_id=o.organization_id;
 if parts is null then raise exception 'لم تكتمل مكونات المجمعة'; end if;
 insert into order_workflow_lines(organization_id,workflow_id,mother_id,product_name,sku,platform_code,
    color,size_label,image_url,warehouse_location,order_qty,pieces_per_offer,amount_cents,trader_id,
    child_id,line_ref,stock_recipe,unit_cost_cents,unit_shipping_cents,unit_commission_cents)
 values(o.organization_id,o.id,m.id,m.name,m.sku,m.platform_code,m.color,m.size_label,m.image_url,
    m.warehouse_location,_qty,actual_pack,_amount,m.supplier_id,_child,_ref,parts,cost,m.shipping_cents,m.commission_cents)
 returning id into line_id;
 return line_id;
end $$;

create function public.set_sale_units(_line uuid,_held int,_shipped int,_restocked int)
returns void language plpgsql security definer set search_path=public as $$
declare l order_workflow_lines; m mother_products; o order_workflow; part record;
  balance_delta int; hold_delta int; action text;
begin
 select * into strict l from order_workflow_lines where id=_line for update;
 select * into strict o from order_workflow where id=l.workflow_id and organization_id=l.organization_id;
 if l.stock_recipe is null or jsonb_array_length(l.stock_recipe)=0 then raise exception 'طلب سابق بلا وصفة مؤكدة، يحتاج مراجعة'; end if;
 if least(_held,_shipped,_restocked)<0 or _held+_shipped>l.order_qty or _restocked>_shipped
    or _shipped<l.units_shipped or _restocked<l.units_returned then raise exception 'حركة طلب غير متوافقة'; end if;
 if (l.units_held,l.units_shipped,l.units_returned)=(_held,_shipped,_restocked) then return; end if;
 for part in select * from jsonb_to_recordset(l.stock_recipe) x(id uuid,pieces integer) order by id loop
   select * into strict m from mother_products where id=part.id and organization_id=l.organization_id for update;
   hold_delta:=(_held-l.units_held)*part.pieces;
   balance_delta:=(l.units_shipped-_shipped+_restocked-l.units_returned)*part.pieces;
   if hold_delta>balance_delta and (m.status<>'active' or not m.active or mother_available(m)<hold_delta-balance_delta) then
      raise exception 'المتاح من % هو % قطعة',m.sku,mother_available(m); end if;
   action:=case when balance_delta<0 then 'ship' when balance_delta>0 then 'restock' when hold_delta<0 then 'release' else 'reserve' end;
   update mother_products set on_hand=on_hand+balance_delta,reserved=reserved+hold_delta,updated_at=now(),
    seed_transaction=null,stock_pending=false where id=m.id returning * into m;
   insert into mother_stock_ledger(organization_id,mother_id,child_offer_id,workflow_line_id,external_order_ref,event,
      delta_on_hand,delta_reserved,on_hand_after,reserved_after,reason)
     values(l.organization_id,m.id,l.child_id,l.id,o.order_ref,action,balance_delta,hold_delta,m.on_hand,m.reserved,o.order_ref);
   insert into mother_activity(organization_id,mother_id,child_offer_id,event,detail,actor_id)
     values(l.organization_id,m.id,l.child_id,action,o.order_ref||' • '||abs(coalesce(nullif(balance_delta,0),hold_delta))||' قطعة',auth.uid());
 end loop;
 update order_workflow_lines set units_held=_held,units_shipped=_shipped,units_returned=_restocked where id=l.id;
end $$;
revoke all on function public.capture_sale_line(uuid,uuid,uuid,int,int,int,text),
 public.set_sale_units(uuid,int,int,int) from public,anon,authenticated,service_role;

create function public.create_manual_order(_org uuid,_data jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare o order_workflow; input_ref text:=nullif(trim(_data->>'ref'),''); ln jsonb;
 id_line uuid; cnt integer:=0; total int; units int;
begin
 if not section_allowed(_org,'الطلبات') or not has_org_role(_org,array['admin','ops']::app_role[]) then
   raise exception 'غير مسموح بإنشاء الطلبات'; end if;
 if input_ref is null or jsonb_typeof(_data->'lines') is distinct from 'array' or jsonb_array_length(_data->'lines') not between 1 and 100 then
    raise exception 'أدخل مرجع الطلب وبنوده'; end if;
 select sum((value->>'amount')::int) into total from jsonb_array_elements(_data->'lines');
 insert into order_workflow(organization_id,order_ref,customer_name,store_name,channel,amount_cents,ship_by,request_data)
   values(_org,input_ref,nullif(trim(_data->>'customer'),''),nullif(trim(_data->>'store'),''),'manual',total,
     nullif(_data->>'ship_by','')::timestamptz,_data)
   on conflict(organization_id,order_ref) do nothing returning * into o;
 if not found then
   select * into strict o from order_workflow where organization_id=_org and order_ref=input_ref;
   if o.request_data is distinct from _data then raise exception 'الرقم مستخدم في طلب مختلف'; end if;
   return o.id;
 end if;
 for ln in select value from jsonb_array_elements(_data->'lines') order by value->>'mother_id' loop
  cnt:=cnt+1; units:=(ln->>'qty')::int;
  id_line:=capture_sale_line(o.id,(ln->>'mother_id')::uuid,(ln->>'child_id')::uuid,
            (ln->>'amount')::int,units,(ln->>'pieces')::int,cnt::text);
  perform set_sale_units(id_line,units,0,0);
 end loop;
 update order_workflow set profit_cents=(select case when bool_and(unit_cost_cents is not null and
   unit_shipping_cents is not null and unit_commission_cents is not null) then
    sum(amount_cents-(unit_cost_cents+unit_shipping_cents+unit_commission_cents)*order_qty) end
    from order_workflow_lines where workflow_id=o.id) where id=o.id;
 return o.id;
end $$;
create function public.progress_orders(_org uuid,_orders uuid[],_stage text,_options jsonb default '{}')
returns integer language plpgsql security definer set search_path=public as $$
declare o order_workflow; l order_workflow_lines; n int:=0; pkg text:=_options->>'package_type'; outcome text:=_options->>'outcome';
begin
 if not section_allowed(_org,'الطلبات') or not can_operate(_org) then raise exception 'غير مسموح'; end if;
 if coalesce(cardinality(_orders),0) not between 1 and 200 then raise exception 'حدّد الطلبات'; end if;
 for o in select * from order_workflow where organization_id=_org and id=any(_orders) order by id for update loop
  n:=n+1;
  if o.channel<>'manual' then raise exception 'طلبات المنصة الخارجية للقراءة فقط'; end if;
  if o.stage=_stage then
    if _stage='returned' and outcome is distinct from o.return_outcome then raise exception 'يوجد فحص مرتجع سابق'; end if;
    continue;
  end if;
  if not ((_stage='preparing' and o.stage='new')
   or (_stage='confirmed' and o.stage in ('new','preparing'))
   or (_stage='awaiting_shipment' and o.stage='confirmed')
   or (_stage='shipped' and o.stage='awaiting_shipment')
   or (_stage='delivered' and o.stage='shipped')
   or (_stage='cancelled' and o.stage in ('new','preparing','confirmed','awaiting_shipment'))
   or (_stage='returned' and o.stage in ('shipped','delivered'))) then raise exception 'انتقال حالة غير صالح للطلب %',o.order_ref; end if;
  if _stage='confirmed' and coalesce(pkg,'') not in ('pakket','brievenbus') then raise exception 'اختر نوع التغليف'; end if;
  if _stage='returned' and coalesce(outcome,'') not in ('restock','dispose') then raise exception 'افحص المرتجع أولاً'; end if;
  for l in select * from order_workflow_lines where workflow_id=o.id and organization_id=_org order by id for update loop
    if _stage='cancelled' then perform set_sale_units(l.id,0,0,0);
    elsif _stage='shipped' then perform set_sale_units(l.id,0,l.order_qty,0);
    elsif _stage='returned' and outcome='restock' then perform set_sale_units(l.id,0,l.order_qty,l.order_qty);
    end if;
  end loop;
  if not found then raise exception 'لا توجد بنود طلب'; end if;
  update order_workflow set stage=_stage,updated_at=now(),
    package_type=case when _stage='confirmed' then pkg else package_type end,
    confirmed_at=case when _stage='confirmed' then now() else confirmed_at end,
    label_source=case when _stage='confirmed' then 'own' else label_source end,
    tracking_code=coalesce(nullif(trim(_options->>'tracking_code'),''),tracking_code),
    tracking_state=case when _stage='delivered' then 'delivered'
     when _stage='shipped' then case when coalesce(nullif(trim(_options->>'tracking_code'),''),tracking_code) is null then 'no_scan' else 'in_transit' end
     else tracking_state end,
    shipped_at=case when _stage='shipped' then now() else shipped_at end,
    return_outcome=case when _stage='returned' then outcome else return_outcome end where id=o.id;
  insert into audit_log(entity,entity_id,action,new_data,user_id,organization_id)
   values('order_workflow',o.id::text,_stage,_options,auth.uid(),_org);
 end loop;
 if n<>cardinality(_orders) then raise exception 'تعذّر الوصول لكل الطلبات'; end if;
 return n;
end $$;
revoke all on function public.create_manual_order(uuid,jsonb),public.progress_orders(uuid,uuid[],text,jsonb) from public,anon;
grant execute on function public.create_manual_order(uuid,jsonb),public.progress_orders(uuid,uuid[],text,jsonb) to authenticated;
