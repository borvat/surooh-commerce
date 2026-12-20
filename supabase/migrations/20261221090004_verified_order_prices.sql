-- A stock reservation may arrive before the item prices. Do not issue
-- documents for a partially priced order. Replay inspections when pricing
-- catches up, using the original numbered document as the immutable basis.
create function commerce_private.credit_inspection(_id uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
declare x return_inspections; o order_workflow; l order_workflow_lines;
 orig seller_documents; part jsonb; basis int; sold int; credited int; amount int;
begin
 select * into strict x from return_inspections where id=_id;
 select * into strict l from order_workflow_lines where id=x.workflow_line_id and organization_id=x.organization_id;
 select * into strict o from order_workflow where id=l.workflow_id and organization_id=l.organization_id;
 select * into orig from seller_documents where organization_id=x.organization_id and source_key=o.order_ref
   and event_key='sale' for update;
 if not found or exists(select from seller_documents where original_id=orig.id and event_key='return:'||_id)
   then return; end if;
 select value into part from jsonb_array_elements(orig.items) where value->>'line_ref'=l.line_ref;
 if part is null then
   -- A document issued before line references were captured.
   if l.amount_cents<=0 then return; end if;
   basis:=l.amount_cents; sold:=l.order_qty;
 else
   basis:=(part->>'amount')::int; sold:=(part->>'qty')::int;
 end if;
 select coalesce(sum((items#>>'{0,qty}')::int),0) into credited from seller_documents
   where original_id=orig.id and event_key like 'return:%' and items#>>'{0,line_ref}'=l.line_ref;
 if basis is null or sold is null or sold<1 or credited+x.quantity>sold then return; end if;
 -- Cumulative rounding preserves the last cent across multiple inspections.
 amount:=round(basis::numeric*(credited+x.quantity)/sold)-round(basis::numeric*credited/sold);
 perform save_document(o.organization_id,o.channel_id,o.order_ref,'return:'||_id,orig.order_reference,amount,
   jsonb_build_array(jsonb_build_object('line_ref',l.line_ref,'name',l.product_name,'sku',l.sku,'qty',x.quantity,'amount',amount)));
end $$;
revoke all on function commerce_private.credit_inspection(uuid) from public,anon,authenticated,service_role;

create or replace function public.document_for_inspection() returns trigger
 language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform commerce_private.credit_inspection(new.id);
 return null;
end $$;

create or replace function public.document_for_retail_order() returns trigger
 language plpgsql security definer set search_path=public,pg_temp as $$
declare src text:='bol:'||new.channel_id||':'||new.external_id;
 items jsonb; original seller_documents; remaining int; amount int; inspected uuid; workflow uuid;
begin
 if new.kind<>'order' or new.occurred_at is null or not exists(select from sales_channels where id=new.channel_id
    and organization_id=new.organization_id and inventory_from<=new.occurred_at and not is_demo) then return null; end if;
 if tg_op='UPDATE' and (new.status,new.amount_cents,new.occurred_at,new.raw->'orderItems')
    is not distinct from (old.status,old.amount_cents,old.occurred_at,old.raw->'orderItems') then return null; end if;
 select * into original from seller_documents where organization_id=new.organization_id and source_key=src and event_key='sale';
 if new.status='CANCELLED' then
   if original.id is not null then
     select original.amount_cents-coalesce(sum(amount_cents),0) into remaining from seller_documents where original_id=original.id;
     if remaining>0 then perform save_document(new.organization_id,new.channel_id,src,'cancelled',new.external_id,remaining,
       case when remaining<>original.amount_cents then
        jsonb_build_array(jsonb_build_object('name','إلغاء الرصيد المتبقي','qty',1,'amount',remaining)) end); end if;
   end if;
   return null;
 end if;
 if coalesce(new.status,'') not in ('OPEN','SHIPPED') or jsonb_typeof(new.raw->'orderItems') is distinct from 'array' then return null; end if;

 with parts as (
    select i, (i->>'quantity')::int as qty, coalesce((i->>'quantityCancelled')::int,0) as cancelled
    from jsonb_array_elements(new.raw->'orderItems') i
 ), priced as (
    select i,qty,qty-cancelled as n,case
      when cancelled=0 and i->>'totalPrice' is not null then round((i->>'totalPrice')::numeric*100)::int
      when i->>'unitPrice' is not null then (qty-cancelled)*round((i->>'unitPrice')::numeric*100)::int
      else round((i->>'totalPrice')::numeric*100*(qty-cancelled)/nullif(qty,0))::int end as cents
    from parts
 )
 select jsonb_agg(jsonb_build_object(
    'line_ref',i->>'orderItemId','name',coalesce(i#>>'{product,title}',i#>>'{product,ean}',i->>'ean',i->>'orderItemId'),
    'sku',coalesce(i#>>'{product,ean}',i->>'ean'),'qty',n,'amount',cents) order by i->>'orderItemId') filter(where n>0),
    sum(cents) filter(where n>0)
 into items,amount from priced
 having count(*)=count(distinct nullif(i->>'orderItemId',''))
    and bool_and(qty is not null and qty>0 and n between 0 and qty and (n=0 or (cents is not null and cents>=0)));
 if items is null or amount is null or (new.amount_cents is not null and amount<>new.amount_cents) then return null; end if;
 if original.id is null then
   perform save_document(new.organization_id,new.channel_id,src,'sale',new.external_id,amount,items);
   select id into workflow from order_workflow where organization_id=new.organization_id
     and channel_id=new.channel_id and order_ref=src;
   if workflow is not null then
     update order_workflow_lines l set amount_cents=(p->>'amount')::int
       from jsonb_array_elements(items) p where l.workflow_id=workflow and l.line_ref=p->>'line_ref'
       and l.amount_cents=0 and (p->>'amount')::int>0 and l.order_qty=(p->>'qty')::int;
     for inspected in select x.id from return_inspections x join order_workflow_lines l on x.workflow_line_id=l.id
       where l.workflow_id=workflow and x.organization_id=new.organization_id order by x.created_at,x.id loop
         perform commerce_private.credit_inspection(inspected);
     end loop;
   end if;
 elsif amount<original.amount_cents and exists(select from jsonb_array_elements(new.raw->'orderItems') e where (e->>'quantityCancelled')::int>0) then
   select original.amount_cents-coalesce(sum(amount_cents),0)-amount into remaining
    from seller_documents where original_id=original.id and event_key like 'partial:%';
   if remaining>0 then perform save_document(new.organization_id,new.channel_id,src,'partial:'||amount,new.external_id,remaining,
     jsonb_build_array(jsonb_build_object('name','إلغاء جزئي','qty',1,'amount',remaining))); end if;
 end if;
 return null;
exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
 return null;
end $$;
