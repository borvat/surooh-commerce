-- Observations belong to one account. Marketplace balances and quotes are
-- never applied to a warehouse balance or booked as an actual charge.
alter table public.mother_child_offers add column quoted_commission_cents int check(quoted_commission_cents>=0),
 add column quoted_price_cents int check(quoted_price_cents>=0),add column commission_quoted_at timestamptz;
create table public.retail_invoice_requests(
 organization_id uuid not null references public.organizations,
 channel_id uuid not null references public.sales_channels, shipment_id text not null,
 order_reference text not null,status text not null,observed_at timestamptz not null default now(),
 primary key(channel_id,shipment_id)
);
alter table public.retail_invoice_requests enable row level security;
revoke all on public.retail_invoice_requests from public,anon,authenticated;
grant select on public.retail_invoice_requests to authenticated;
create policy read_requested_invoices on public.retail_invoice_requests for select to authenticated
 using(section_allowed(organization_id,'المالية'));

-- Prioritize missing photos but reserve capacity for a full catalogue
-- rotation even if the vendor never provides a photo for a given EAN.
create function public.catalog_refresh_batch(_channel uuid)
returns table(external_offer_id text, external_ean text,product_id uuid,bol_product_id text, needs_photo boolean)
language sql stable security definer set search_path=public as $$
 with eligible as (
  select l.id,l.external_offer_id,l.external_ean,l.product_id,l.bol_product_id,
   nullif(trim(p.image_url),'') is null as needs_photo,l.enriched_at
  from channel_listings l join products p on p.id=l.product_id and p.organization_id=l.organization_id
   join sales_channels c on c.id=l.channel_id and c.organization_id=l.organization_id
  where l.channel_id=_channel and c.provider='bol' and not c.is_demo and not p.is_demo and c.active and c.status='connected'
    and l.active and l.external_offer_id is not null and l.raw->>'demo' is distinct from 'true'
 ), priority as (
  select e.id from eligible e where e.needs_photo order by e.enriched_at nulls first,e.id limit 28
 )
 select e.external_offer_id::text,e.external_ean::text,e.product_id,e.bol_product_id::text,e.needs_photo
 from eligible e left join priority q using(id)
 order by (q.id is null),e.enriched_at nulls first,e.id limit 50
$$;

create function public.apply_retail_observations(_channel uuid,_run uuid,_source text,_rows jsonb) returns integer
language plpgsql security definer set search_path=public as $$
declare c sales_channels; n int;
begin
 select * into strict c from sales_channels where id=_channel and sync_run_id=_run and sync_status='running'
  and sync_locked_until>clock_timestamp() and not is_demo and active and provider='bol' and status='connected' for update;
 if jsonb_typeof(_rows) is distinct from 'array' then raise exception 'Missing observation list'; end if;
 if _source='inventory' then
  if exists(select from jsonb_to_recordset(_rows) as i(ean text,units int)
   where i.ean is null or i.ean!~'^[0-9]{8,14}$' or i.units is null or i.units<0) then raise exception 'Invalid inventory reading'; end if;
  -- Only full validated results enter this branch. Missing EAN means
  -- unknown: do not advertise a made-up zero or retain a stale number.
  with totals as (select ean,sum(units)::int amount from jsonb_to_recordset(_rows) as i(ean text,units int) group by ean),
   projection as (
    select k.id,t.amount from mother_child_offers k left join totals t on t.ean=k.ean
    where k.organization_id=c.organization_id and k.channel_id=c.id and k.fulfillment='FBB' and k.lvb_stock is distinct from t.amount
   )
   update mother_child_offers o set lvb_stock=p.amount from projection p where o.id=p.id;
 elsif _source='commissions' then
  update mother_child_offers o set quoted_commission_cents=r.cents,quoted_price_cents=r.price,commission_quoted_at=now()
    from jsonb_to_recordset(_rows) as r(offer text,ean text,cents int,price int)
    where o.organization_id=c.organization_id and o.channel_id=c.id and o.bol_offer_id=r.offer and o.ean=r.ean
      and r.cents>=0 and r.price>=0;
 elsif _source='invoice_requests' then
  insert into retail_invoice_requests(organization_id,channel_id,shipment_id,order_reference,status)
    select c.organization_id,c.id,r.shipment,r.ref,r.state from jsonb_to_recordset(_rows) as r(shipment text,ref text,state text)
   on conflict(channel_id,shipment_id) do update set order_reference=excluded.order_reference,status=excluded.status,observed_at=now();
 else raise exception 'Unsupported observation source';
 end if;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.apply_retail_observations(uuid,uuid,text,jsonb),public.catalog_refresh_batch(uuid) from public,anon,authenticated;
grant execute on function public.apply_retail_observations(uuid,uuid,text,jsonb),public.catalog_refresh_batch(uuid) to service_role;
