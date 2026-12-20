-- Numbered internal documents. No payment matching, tax filing,
-- external uploads or email. An incomplete seller profile stays a draft.
create table public.seller_documents(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations,
 channel_id uuid references public.sales_channels,
 source_key text not null,
 event_key text not null,
 order_reference text not null,
 document_no text not null,
 kind text not null check(kind in ('invoice','credit')),
 original_id uuid references public.seller_documents,
 amount_cents int not null check(amount_cents>=0),
 seller jsonb not null, items jsonb not null, draft boolean not null,
 created_at timestamptz not null default now(),
 unique(organization_id,source_key,event_key),unique(organization_id,document_no)
);
alter table public.seller_documents enable row level security;
revoke all on public.seller_documents from public,anon,authenticated,service_role;
grant select on public.seller_documents to authenticated,service_role;
create policy read_documents on public.seller_documents for select to authenticated using(section_allowed(organization_id,'المالية'));

create function public.save_document(_org uuid,_channel uuid,_source text,_event text,_ref text,_amount int,_items jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare conf company_invoicing; store sales_channels; org organizations; orig seller_documents; copy jsonb;
 doc_id uuid; num text; draft_doc boolean; credit boolean:=_event<>'sale'; credit_left integer;
begin
 if _amount is null or _amount<0 then return null; end if;
 if exists(select from seller_documents where organization_id=_org and source_key=_source and event_key=_event) then
  return (select id from seller_documents where organization_id=_org and source_key=_source and event_key=_event);
 end if;
 insert into company_invoicing(organization_id) values(_org) on conflict do nothing;
 select * into strict conf from company_invoicing where organization_id=_org for update;
 select id into doc_id from seller_documents where organization_id=_org and source_key=_source and event_key=_event;
 if found then return doc_id; end if;
 if credit then
   select * into orig from seller_documents where organization_id=_org and source_key=_source and event_key='sale';
   if not found then return null; end if;
   select orig.amount_cents-coalesce(sum(amount_cents),0) into credit_left from seller_documents where original_id=orig.id;
   if credit_left<=0 then return null; end if;
   _amount:=least(credit_left,_amount);
   copy:=orig.seller; draft_doc:=orig.draft;
 else
   select * into strict org from organizations where id=_org;
   select * into store from sales_channels where organization_id=_org and not is_demo and (_channel is null or id=_channel)
    order by (onboarding_state='active') desc,created_at,id limit 1;
   if _channel is not null and store.id is null then return null; end if;
   copy:=jsonb_build_object('name',coalesce(store.legal_name,org.legal_name,org.name),
    'store',store.store_name,'logo',coalesce(store.logo_data,org.logo_data),
    'kvk',coalesce(store.kvk_number,org.kvk_number),'vat',coalesce(store.vat_number,org.vat_number),
    'email',coalesce(store.contact_email,org.contact_email),'address',concat_ws(' · ',coalesce(store.address_line1,org.address_line1),
    coalesce(store.postal_code,org.postal_code),coalesce(store.city,org.city),coalesce(store.country,org.country)),
    'iban',coalesce(store.iban,org.iban),'accent',conf.accent,'template',conf.template,'thank_you',conf.thank_you);
   draft_doc:=coalesce(store.onboarding_state<>'active',true);
 end if;
 num:=conf.prefix||'-'||lpad(conf.next_number::text,greatest(6,length(conf.next_number::text)),'0');
 insert into seller_documents(organization_id,channel_id,source_key,event_key,order_reference,document_no,kind,amount_cents,seller,items,original_id,draft)
  values(_org,_channel,_source,_event,_ref,num,case when credit then 'credit' else 'invoice' end,_amount,copy,
   coalesce(_items,orig.items,'[]'::jsonb),orig.id,draft_doc) returning id into doc_id;
 update company_invoicing set next_number=next_number+1 where organization_id=_org;
 return doc_id;
end $$;

create function public.document_for_manual_order() returns trigger language plpgsql security definer set search_path=public as $$
declare items jsonb; src text:='manual:'||new.id;
begin
 if new.channel_id is not null or new.channel<>'manual' then return null; end if;
 if tg_op='INSERT' then
   select jsonb_agg(jsonb_build_object('name',product_name,'sku',sku,'qty',order_qty,'amount',amount_cents) order by line_ref)
    into items from order_workflow_lines where workflow_id=new.id and organization_id=new.organization_id;
   if items is null then return null; end if;
   perform save_document(new.organization_id,null,src,'sale',new.order_ref,new.amount_cents,items);
 elsif new.stage in ('cancelled','returned') and old.stage<>new.stage then
   perform save_document(new.organization_id,null,src,new.stage,new.order_ref,new.amount_cents,null);
 end if;
 return null;
end $$;
create constraint trigger manual_document after insert or update on public.order_workflow
 deferrable initially deferred for each row execute function public.document_for_manual_order();

create function public.document_for_retail_order() returns trigger language plpgsql security definer set search_path=public as $$
declare src text:='bol:'||new.channel_id||':'||new.external_id; items jsonb; original seller_documents; remaining int; amount int;
begin
 if new.kind<>'order' or new.occurred_at is null or not exists(select from sales_channels where id=new.channel_id
    and organization_id=new.organization_id and inventory_from<=new.occurred_at and not is_demo) then return null; end if;
 if tg_op='UPDATE' and (new.status,new.amount_cents) is not distinct from (old.status,old.amount_cents) then return null; end if;
 select * into original from seller_documents where organization_id=new.organization_id and source_key=src and event_key='sale';
 if new.status='CANCELLED' then
   if original.id is not null then perform save_document(new.organization_id,new.channel_id,src,'cancelled',new.external_id,original.amount_cents,null); end if;
   return null;
 end if;
 if new.amount_cents is null then return null; end if;
 if original.id is null then
   select jsonb_agg(jsonb_build_object(
    'name',coalesce(i#>>'{product,title}',i#>>'{product,ean}',i->>'ean',i->>'orderItemId'),
    'sku',coalesce(i#>>'{product,ean}',i->>'ean'),'qty',n,
    'amount',case when coalesce((i->>'quantityCancelled')::int,0)=0 and i->>'totalPrice' is not null
      then round((i->>'totalPrice')::numeric*100)::int
      when i->>'unitPrice' is not null then n*round((i->>'unitPrice')::numeric*100)::int
      else round((i->>'totalPrice')::numeric*100*n/nullif((i->>'quantity')::int,0))::int end))
    into items from jsonb_array_elements(new.raw->'orderItems') i,
    lateral(select coalesce((i->>'quantity')::int,1)-coalesce((i->>'quantityCancelled')::int,0) as n) q where n>0;
   if items is not null then perform save_document(new.organization_id,new.channel_id,src,'sale',new.external_id,new.amount_cents,items); end if;
 elsif new.amount_cents<original.amount_cents and exists(select from jsonb_array_elements(new.raw->'orderItems') e where (e->>'quantityCancelled')::int>0) then
   select original.amount_cents-coalesce(sum(amount_cents),0)-new.amount_cents into remaining
    from seller_documents where original_id=original.id and event_key like 'partial:%';
   if remaining>0 then perform save_document(new.organization_id,new.channel_id,src,'partial:'||new.amount_cents,new.external_id,remaining,
     jsonb_build_array(jsonb_build_object('name','إلغاء جزئي','qty',1,'amount',remaining))); end if;
 end if;
 return null;
exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
 -- Bad input is visible in the order review, never a fake invoice of zero.
 return null;
end $$;
create trigger retail_documents after insert or update of raw,status,amount_cents on public.bol_readonly_records
 for each row execute function public.document_for_retail_order();

create function public.document_for_inspection() returns trigger language plpgsql security definer set search_path=public as $$
declare o order_workflow; l order_workflow_lines; amount int;
begin
 select * into strict l from order_workflow_lines where id=new.workflow_line_id and organization_id=new.organization_id;
 select * into strict o from order_workflow where id=l.workflow_id and organization_id=new.organization_id;
 amount:=round(l.amount_cents::numeric*new.quantity/l.order_qty);
 perform save_document(o.organization_id,o.channel_id,o.order_ref,'return:'||new.id,split_part(o.order_ref,':',3),amount,
   jsonb_build_array(jsonb_build_object('name',l.product_name,'sku',l.sku,'qty',new.quantity,'amount',amount)));
 return null;
end $$;
create trigger inspected_document after insert on public.return_inspections
 for each row execute function public.document_for_inspection();
revoke all on function public.save_document(uuid,uuid,text,text,text,int,jsonb),public.document_for_manual_order(),
 public.document_for_retail_order(),public.document_for_inspection() from public,anon,authenticated,service_role;

