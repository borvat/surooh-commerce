-- An unsuccessful photo lookup is not a completed enrichment. Use a
-- separate clock for rotation, otherwise the same no-photo offers can
-- prevent older entries from ever being refreshed.
alter table public.channel_listings add column catalog_checked_at timestamptz;
update public.channel_listings l set
  catalog_checked_at=l.enriched_at,
  enriched_at=case when nullif(trim(p.image_url),'') is not null then l.enriched_at end
from public.products p join public.sales_channels c on c.organization_id=p.organization_id
where p.id=l.product_id and c.id=l.channel_id and c.provider='bol' and not c.is_demo
  and l.enriched_at is not null;
create index rotation_by_account on public.channel_listings(channel_id,catalog_checked_at nulls first,id) where active;
create or replace function public.catalog_refresh_batch(_channel uuid)
returns table(external_offer_id text, external_ean text,product_id uuid,bol_product_id text, needs_photo boolean)
language sql stable security definer set search_path=public as $$
 with eligible as (
  select l.id,l.external_offer_id,l.external_ean,l.product_id,l.bol_product_id,
   nullif(trim(p.image_url),'') is null as needs_photo,l.catalog_checked_at
  from channel_listings l join products p on p.id=l.product_id and p.organization_id=l.organization_id
   join sales_channels c on c.id=l.channel_id and c.organization_id=l.organization_id
  where l.channel_id=_channel and c.provider='bol' and not c.is_demo and not p.is_demo and c.active and c.status='connected'
    and l.active and l.external_offer_id is not null and l.raw->>'demo' is distinct from 'true'
 ), priority as (
  select e.id from eligible e where e.needs_photo order by e.catalog_checked_at nulls first,e.id limit 28
 )
 select e.external_offer_id::text,e.external_ean::text,e.product_id,e.bol_product_id::text,e.needs_photo
 from eligible e left join priority q using(id)
 order by (q.id is null),e.catalog_checked_at nulls first,e.id limit 50
$$;

-- Browser sessions cannot manufacture official observations. Server
-- functions check membership, section and channel before reading the API.
alter function public.apply_bol_enrichment(uuid,jsonb) rename to record_offer_values;
revoke all on function public.record_offer_values(uuid,jsonb) from public,anon,authenticated,service_role;

create function public.apply_bol_enrichment(_channel_id uuid,_rows jsonb) returns integer
language plpgsql security definer set search_path=public as $$
declare applied integer; expected integer;
begin
 if jsonb_typeof(_rows) is distinct from 'array' or jsonb_array_length(_rows)>60 then
   raise exception 'Invalid offer batch';
 end if;
 if not exists(select from sales_channels where id=_channel_id and provider='bol' and status='connected'
    and active and not is_demo for share) then raise exception 'Inactive account'; end if;
 expected:=public.record_offer_values(_channel_id,_rows);
 update public.channel_listings l set
    catalog_checked_at=clock_timestamp(),
    enriched_at=case when nullif(trim(p.image_url),'') is not null then l.enriched_at end
   from public.products p where p.id=l.product_id and p.organization_id=l.organization_id
    and l.channel_id=_channel_id and l.active and l.external_offer_id in
      (select row->>'offerId' from jsonb_array_elements(_rows) row);
 get diagnostics applied=row_count;
 if applied<>expected then raise exception 'Offer batch changed during refresh'; end if;
 return applied;
end $$;

revoke all on function public.apply_bol_enrichment(uuid,jsonb),public.apply_bol_attributes(uuid,jsonb),
 public.upsert_bol_offers(uuid,jsonb,boolean),public.ensure_bol_mother_child(uuid)
 from public,anon,authenticated;
grant execute on function public.apply_bol_enrichment(uuid,jsonb),public.apply_bol_attributes(uuid,jsonb),
 public.upsert_bol_offers(uuid,jsonb,boolean) to service_role;
