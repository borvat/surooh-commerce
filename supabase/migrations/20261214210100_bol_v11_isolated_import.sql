-- Review branch only. Apply through a separately approved staging migration.
-- No marketplace writes; the existing live_write_enabled CHECK remains in force.
-- Fail migration if historic cross-tenant relationships exist; never silently move data.
alter table public.sales_channels add constraint sales_channels_id_org_key unique (id, organization_id);
alter table public.products add constraint products_id_org_key unique (id, organization_id);
alter table public.channel_listings
  add constraint cl_channel_org_fk foreign key (channel_id, organization_id) references public.sales_channels(id, organization_id),
  add constraint cl_product_org_fk foreign key (product_id, organization_id) references public.products(id, organization_id),
  add constraint cl_id_channel_org_key unique (id, channel_id, organization_id),
  add column bol_on_hold boolean,
  add column bol_country_availabilities jsonb,
  add column bol_bundle_prices jsonb,
  add column bol_condition_details jsonb,
  add column bol_managed_by_retailer boolean,
  add column bol_enrichment_error text;
alter table public.channel_credentials
  add constraint credentials_channel_org_fk foreign key (channel_id, organization_id) references public.sales_channels(id, organization_id),
  add column bound_retailer_id text,
  add column credential_version uuid not null default gen_random_uuid();
alter table public.inventory_outbox
  add constraint outbox_listing_channel_org_fk foreign key (listing_id, channel_id, organization_id)
    references public.channel_listings(id, channel_id, organization_id);
alter table public.sales_channels
  add column bol_import_run_id uuid,
  add column bol_import_started_at timestamptz,
  add column bol_import_state text not null default 'never' check (bol_import_state in ('never','running','succeeded','failed')),
  add column bol_fbb_synced_at timestamptz,
  add column bol_fbb_state text not null default 'never' check (bol_fbb_state in ('never','synced','unavailable'));

-- Preserve an existing recorded identity, but always compare with the live token before any read/apply.
update public.channel_credentials c set bound_retailer_id = nullif(s.retailer_id,'')
from public.sales_channels s where s.id = c.channel_id;
create unique index credentials_org_retailer_unique on public.channel_credentials(organization_id,bound_retailer_id) where bound_retailer_id is not null;

create table public.bol_fbb_inventory (
  channel_id uuid not null,
  organization_id uuid not null,
  bsku text not null,
  ean text not null check (ean ~ '^[0-9]{8,14}$'),
  regular_stock integer not null check (regular_stock >= 0),
  graded_stock integer not null check (graded_stock >= 0),
  title text,
  observed_at timestamptz not null default now(),
  primary key (channel_id, bsku),
  foreign key (channel_id, organization_id) references public.sales_channels(id, organization_id) on delete cascade
);
alter table public.bol_fbb_inventory enable row level security;
grant select on public.bol_fbb_inventory to authenticated;
grant all on public.bol_fbb_inventory to service_role;
create policy "fbb inventory org read" on public.bol_fbb_inventory for select to authenticated using (public.is_org_member(organization_id));

-- Stop direct browser writes to trusted retailer identity and snapshot status.
-- Existing channel settings (stock buffer/cap) are still editable.
create function public.guard_bol_channel_metadata() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_op = 'INSERT' then
      if new.retailer_id is not null or new.retailer_info is not null or new.is_demo or new.status = 'connected'
        or new.bol_import_run_id is not null or new.bol_import_state <> 'never' or new.bol_fbb_state <> 'never'
        or new.bol_import_started_at is not null or new.bol_fbb_synced_at is not null or new.last_product_sync_at is not null
      then raise exception 'Trusted Bol metadata is server managed'; end if;
    elsif new.retailer_id is distinct from old.retailer_id or new.retailer_info is distinct from old.retailer_info
      or new.retailer_name is distinct from old.retailer_name or new.retailer_synced_at is distinct from old.retailer_synced_at
      or new.is_demo is distinct from old.is_demo or new.status is distinct from old.status or new.provider is distinct from old.provider
      or new.bol_import_run_id is distinct from old.bol_import_run_id or new.bol_import_state is distinct from old.bol_import_state
      or new.bol_import_started_at is distinct from old.bol_import_started_at or new.bol_fbb_state is distinct from old.bol_fbb_state
      or new.bol_fbb_synced_at is distinct from old.bol_fbb_synced_at or new.last_product_sync_at is distinct from old.last_product_sync_at
    then raise exception 'Trusted Bol metadata is server managed'; end if;
  end if;
  return new;
end $$;
create trigger guard_bol_channel_metadata before insert or update on public.sales_channels for each row execute function public.guard_bol_channel_metadata();

-- Existing imported rows cannot be moved or have remote identity changed by the mapping editor/CSV.
-- Service import is allowed to refresh a remote EAN; a separate service operation is needed for rebinding.
create function public.guard_bol_listing_identity() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and current_user in ('authenticated','anon') and
    (new.raw is not null or exists(select 1 from public.sales_channels s where s.id=new.channel_id and s.provider='bol' and s.retailer_id is not null))
    then raise exception 'Use verified Bol import for this account'; end if;
  if tg_op = 'UPDATE' and current_user in ('authenticated','anon') and
    (new.raw is distinct from old.raw or (new.channel_id is distinct from old.channel_id and
      exists(select 1 from public.sales_channels s where s.id=new.channel_id and s.provider='bol' and s.retailer_id is not null)))
    then raise exception 'Imported remote data is server managed'; end if;
  if tg_op = 'UPDATE' and old.raw is not null then
    if new.channel_id is distinct from old.channel_id or new.external_offer_id is distinct from old.external_offer_id then
      raise exception 'Imported offer identity is immutable';
    end if;
    if current_user in ('authenticated','anon') and
      (new.raw is distinct from old.raw or new.external_ean is distinct from old.external_ean or
       new.fulfillment_method is distinct from old.fulfillment_method or new.inventory_owner is distinct from old.inventory_owner or
       new.bol_stock is distinct from old.bol_stock or new.bol_corrected_stock is distinct from old.bol_corrected_stock or
       new.unit_price is distinct from old.unit_price or new.for_sale is distinct from old.for_sale or
       new.bol_on_hold is distinct from old.bol_on_hold or new.bol_country_availabilities is distinct from old.bol_country_availabilities or
       new.bol_bundle_prices is distinct from old.bol_bundle_prices or new.bol_condition_details is distinct from old.bol_condition_details or
       new.bol_managed_by_retailer is distinct from old.bol_managed_by_retailer)
    then raise exception 'Imported remote data is server managed'; end if;
  end if;
  return new;
end $$;
create trigger guard_bol_listing_identity before insert or update on public.channel_listings for each row execute function public.guard_bol_listing_identity();

-- Legacy browser-callable snapshot RPCs must not accept arbitrary marketplace data.
revoke execute on function public.upsert_bol_offers(uuid,jsonb,boolean), public.apply_bol_enrichment(uuid,jsonb),
  public.apply_bol_attributes(uuid,jsonb), public.set_channel_retailer(uuid,jsonb), public.set_channel_status(uuid,text,text) from public, anon, authenticated;
-- Existing manual CSV import cannot be used to overwrite trusted connected marketplace rows.
-- Keep its implementation for manual channels, but gate connected Bol channels inside a new wrapper.
alter function public.import_listings(jsonb,boolean) rename to import_listings_legacy;
revoke execute on function public.import_listings_legacy(jsonb,boolean) from public, anon, authenticated;
create function public.import_listings(_rows jsonb, _apply boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from jsonb_array_elements(_rows) r join public.sales_channels s
    on s.organization_id=public.current_org_id() and s.code=trim(r->>'channel_code')
    where s.provider='bol' and (s.retailer_id is not null or exists(select 1 from public.channel_credentials c where c.channel_id=s.id)
      or exists(select 1 from public.channel_listings l where l.channel_id=s.id and l.raw is not null))) then
    raise exception 'Use verified Bol import for this account';
  end if;
  return public.import_listings_legacy(_rows, _apply);
end $$;
revoke execute on function public.import_listings(jsonb,boolean) from public, anon;
grant execute on function public.import_listings(jsonb,boolean) to authenticated;

-- All new integration RPCs are callable only by the backend Service Role.
-- Explicit actor is taken from authenticated server middleware, never from a request payload.
create function public.bol_lock_channel(_actor uuid, _channel uuid) returns public.sales_channels
language plpgsql security definer set search_path = public as $$
declare ch public.sales_channels;
begin
  select * into ch from public.sales_channels where id = _channel and provider = 'bol' and active for update;
  if not found or not exists(select 1 from public.organization_members m
    where m.organization_id=ch.organization_id and m.user_id=_actor and m.role='admin') then
    raise exception 'Bol account not found or access denied';
  end if;
  return ch;
end $$;

create function public.bol_store_connection(_actor uuid, _channel uuid, _expected_version uuid, _info jsonb,
  _client_id text, _ciphertext text, _iv text) returns uuid
language plpgsql security definer set search_path = public as $$
declare ch public.sales_channels; cr public.channel_credentials; rid text := _info->>'retailerId'; rev uuid := gen_random_uuid();
begin
  ch := public.bol_lock_channel(_actor,_channel);
  select * into cr from public.channel_credentials where channel_id=_channel;
  if cr.credential_version is distinct from _expected_version then raise exception 'Credentials changed; retry'; end if;
  if rid is null or rid !~ '^[0-9]{1,32}$' or rid ~ '^0+$' then raise exception 'Invalid retailer identity'; end if;
  if (ch.retailer_id is not null and ch.retailer_id <> rid) or (cr.bound_retailer_id is not null and cr.bound_retailer_id <> rid)
    then raise exception 'Different Bol retailer; use a separate account'; end if;
  if ch.retailer_id is null and cr.bound_retailer_id is null and exists (
    select 1 from public.channel_listings where channel_id=_channel and external_offer_id is not null)
    then raise exception 'Existing unbound or demo offers require manual reconciliation before connecting'; end if;
  if exists (select 1 from public.channel_credentials c where c.bound_retailer_id=rid and c.channel_id<>_channel and c.organization_id=ch.organization_id)
    then raise exception 'This retailer is already connected within the organization'; end if;
  insert into public.channel_credentials(channel_id, organization_id, client_id, client_id_last4, secret_ciphertext, secret_iv, status, last_error, bound_retailer_id, credential_version)
  values (_channel,ch.organization_id,_client_id,right(_client_id,4),_ciphertext,_iv,'verified',null,rid,rev)
  on conflict(channel_id) do update set client_id=excluded.client_id,client_id_last4=excluded.client_id_last4,
    secret_ciphertext=excluded.secret_ciphertext,secret_iv=excluded.secret_iv,status='verified',last_error=null,
    bound_retailer_id=rid,credential_version=rev,updated_at=now();
  update public.sales_channels set retailer_id=rid,retailer_name=nullif(_info->>'displayName',''),retailer_info=_info,
    retailer_synced_at=now(),account_label=coalesce(nullif(_info->>'displayName',''),account_label),
    status='connected',is_demo=false,bol_import_run_id=null,bol_import_started_at=null,bol_import_state='never',
    last_sync_message=null where id=_channel;
  return rev;
end $$;

create function public.bol_assert_connection(_actor uuid, _channel uuid, _version uuid, _retailer text) returns public.sales_channels
language plpgsql security definer set search_path = public as $$
declare ch public.sales_channels;
begin
  ch := public.bol_lock_channel(_actor,_channel);
  if ch.is_demo or ch.status <> 'connected' or ch.retailer_id is distinct from _retailer or _retailer is null or
    not exists(select 1 from public.channel_credentials c where c.channel_id=_channel and c.organization_id=ch.organization_id
      and c.credential_version=_version and c.bound_retailer_id=_retailer and c.status='verified') then
    raise exception 'Bol account identity or credential version changed';
  end if;
  return ch;
end $$;

create function public.bol_begin_import(_actor uuid,_channel uuid,_version uuid,_retailer text) returns uuid
language plpgsql security definer set search_path = public as $$
declare ch public.sales_channels; run uuid:=gen_random_uuid();
begin
  ch:=public.bol_assert_connection(_actor,_channel,_version,_retailer);
  if ch.bol_import_state='running' and ch.bol_import_started_at > now()-interval '30 minutes'
    then raise exception 'Import already running for this account'; end if;
  update public.sales_channels set bol_import_run_id=run,bol_import_started_at=now(),bol_import_state='running',last_sync_message=null where id=_channel;
  return run;
end $$;

create function public.bol_fail_import(_actor uuid,_channel uuid,_run uuid,_message text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.bol_lock_channel(_actor,_channel);
  update public.sales_channels set bol_import_state='failed',last_sync_message=left(_message,200)
  where id=_channel and bol_import_run_id=_run and bol_import_state='running';
end $$;

-- Shared atomic snapshot writer (private; callers enforce identity, lease and demo rules).
create function public.bol_upsert_snapshot(_channel uuid,_org uuid,_offers jsonb,_demo boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o jsonb; old_l public.channel_listings; pid uuid; _ean text; _sku text; label text; fm public.fulfillment_method;
  n int:=0; created int:=0; disabled int:=0; ids text[];
begin
  if jsonb_typeof(_offers) is distinct from 'array' then raise exception 'Invalid offers array'; end if;
  -- Serialize product matching per organization (same EAN is only a suggested link).
  perform pg_advisory_xact_lock(hashtextextended(_org::text,0));
  if exists(select 1 from jsonb_array_elements(_offers) x where jsonb_typeof(x) is distinct from 'object'
    or jsonb_typeof(x->'offerId') is distinct from 'string' or (x->>'offerId') !~ '^[a-zA-Z0-9_-]{1,128}$'
    or jsonb_typeof(x->'ean') is distinct from 'string' or (x->>'ean') !~ '^[0-9]{8,14}$'
    or coalesce(x->>'fulfilmentMethod','') not in ('FBR','FBB')) then raise exception 'Invalid snapshot offer'; end if;
  if not _demo and exists(select 1 from jsonb_array_elements(_offers) x
    where jsonb_typeof(x->'modifiedAt') is distinct from 'string' or jsonb_typeof(x->'onHoldByRetailer') is distinct from 'boolean'
      or (x->>'stock' is not null and (jsonb_typeof(x->'stock') <> 'number' or (x->>'stock')::numeric<0 or (x->>'stock')::numeric<>trunc((x->>'stock')::numeric)))
      or (x->>'correctedStock' is not null and (jsonb_typeof(x->'correctedStock') <> 'number' or (x->>'correctedStock')::numeric<0 or (x->>'correctedStock')::numeric<>trunc((x->>'correctedStock')::numeric)))
      or (x->>'unitPrice' is not null and (jsonb_typeof(x->'unitPrice') <> 'number' or (x->>'unitPrice')::numeric<=0 or (x->>'unitPrice')::numeric<>round((x->>'unitPrice')::numeric,2))))
    then raise exception 'Invalid snapshot stock, price or date'; end if;
  select coalesce(array_agg(x->>'offerId'),array[]::text[]) into ids from jsonb_array_elements(_offers) x;
  if cardinality(ids)<>(select count(distinct i) from unnest(ids) i) then raise exception 'Duplicate offer'; end if;
  for o in select * from jsonb_array_elements(_offers) loop
    _ean:=o->>'ean'; fm:=(o->>'fulfilmentMethod')::public.fulfillment_method;
    label:=coalesce(nullif(btrim(o->>'title'),''),nullif(btrim(o->>'reference'),''),'EAN '||_ean);
    select * into old_l from public.channel_listings l where l.channel_id=_channel and l.external_offer_id=o->>'offerId' for update;
    if not _demo and old_l.remote_modified_at is not null and (o->>'modifiedAt')::timestamptz < old_l.remote_modified_at
      then raise exception 'Stale remote offer timestamp'; end if;
    -- Keep existing mappings. Changed EAN invalidates confirmation; do not silently move the stock pool.
    pid:=old_l.product_id;
    if pid is null then
      select p.id into pid from public.products p where p.organization_id=_org and p.ean=_ean;
      if pid is null then
        _sku:='BOL-'||_ean;
        if exists(select 1 from public.products p where p.organization_id=_org and p.sku=_sku) then _sku:='BOL-'||gen_random_uuid()::text; end if;
        insert into public.products(organization_id,sku,name,ean,product_type,is_demo)
          values(_org,_sku,label,_ean,'SIMPLE',_demo) returning id into pid;
        created:=created+1;
      end if;
    end if;
    if exists(select 1 from public.products p where p.id=pid and p.is_demo is distinct from _demo)
      then raise exception 'Demo and real products require manual reconciliation'; end if;
    if old_l.id is null then
      insert into public.channel_listings(channel_id,organization_id,product_id,external_offer_id,external_ean,reference,title,
        fulfillment_method,inventory_owner,bol_stock,bol_corrected_stock,for_sale,countries,remote_modified_at,raw,
        unit_price,condition,bol_product_id,bol_on_hold,bol_country_availabilities,bol_bundle_prices,bol_condition_details,bol_managed_by_retailer,
        mapping_status,active,last_synced_at)
      values(_channel,_org,pid,o->>'offerId',_ean,o->>'reference',o->>'title',fm,
        (case when fm='FBB' then 'BOL' else 'INTERNAL' end)::public.inventory_owner,
        (o->>'stock')::int,(o->>'correctedStock')::int,(o->>'forSale')::boolean,
        case when jsonb_typeof(o->'countries')='array' then array(select jsonb_array_elements_text(o->'countries')) end,
        (o->>'modifiedAt')::timestamptz,o,(o->>'unitPrice')::numeric,o->>'condition',o->>'bolProductId',
        (o->>'onHoldByRetailer')::boolean,o->'countryAvailabilities',o->'bundlePrices',o->'conditionDetails',(o->>'managedByRetailer')::boolean,
        'SUGGESTED',true,now());
    else
      update public.channel_listings l set external_ean=_ean,reference=o->>'reference',
        title=case when l.external_ean is distinct from _ean then o->>'title' else coalesce(o->>'title',l.title) end,
        fulfillment_method=fm,inventory_owner=(case when fm='FBB' then 'BOL' else 'INTERNAL' end)::public.inventory_owner,
        bol_stock=(o->>'stock')::int,bol_corrected_stock=(o->>'correctedStock')::int,for_sale=(o->>'forSale')::boolean,
        countries=case when jsonb_typeof(o->'countries')='array' then array(select jsonb_array_elements_text(o->'countries')) end,
        remote_modified_at=(o->>'modifiedAt')::timestamptz,raw=o,
        unit_price=(o->>'unitPrice')::numeric,condition=o->>'condition',
        bol_product_id=case when l.external_ean is distinct from _ean then o->>'bolProductId' else coalesce(o->>'bolProductId',l.bol_product_id) end,
        bol_on_hold=(o->>'onHoldByRetailer')::boolean,bol_country_availabilities=o->'countryAvailabilities',
        bol_bundle_prices=o->'bundlePrices',bol_condition_details=o->'conditionDetails',bol_managed_by_retailer=(o->>'managedByRetailer')::boolean,
        mapping_status=case when l.external_ean is distinct from _ean then 'EXCEPTION'::public.mapping_status
          when l.mapping_status='UNMAPPED' then 'SUGGESTED'::public.mapping_status else l.mapping_status end,
        enriched_at=case when l.external_ean is distinct from _ean then null else l.enriched_at end,
        attrs_synced_at=case when l.external_ean is distinct from _ean then null else l.attrs_synced_at end,
        bol_colour=case when l.external_ean is distinct from _ean then null else l.bol_colour end,
        bol_pack=case when l.external_ean is distinct from _ean then null else l.bol_pack end,
        bol_contents=case when l.external_ean is distinct from _ean then null else l.bol_contents end,
        product_id=pid,active=true,last_synced_at=now()
      where l.id=old_l.id;
    end if;
    n:=n+1;
  end loop;
  update public.channel_listings l set active=false,last_synced_at=now()
    where l.channel_id=_channel and l.organization_id=_org and l.active and l.external_offer_id is not null
      and not(l.external_offer_id=any(ids));
  get diagnostics disabled=row_count;
  -- Remove old pending stock commands for deleted, FBB or unconfirmed offers. No dispatch exists.
  update public.inventory_outbox q set status='superseded' from public.channel_listings l
    where q.listing_id=l.id and q.channel_id=_channel and q.status in ('queued','sending')
      and (not l.active or l.fulfillment_method='FBB' or l.mapping_status<>'CONFIRMED');
  update public.channel_listings set desired_publish_qty=null,sync_status='disabled'
    where channel_id=_channel and (not active or fulfillment_method='FBB' or mapping_status<>'CONFIRMED');
  return jsonb_build_object('imported',n,'new_products',created,'deactivated',disabled,
    'needs_review',(select count(*) from public.channel_listings where channel_id=_channel and active and mapping_status<>'CONFIRMED'),
    'bundles',(select count(distinct l.product_id) from public.channel_listings l join public.products p on p.id=l.product_id
      where l.channel_id=_channel and l.active and p.product_type='BUNDLE'));
end $$;

create function public.bol_apply_snapshot(_actor uuid,_channel uuid,_version uuid,_retailer text,_run uuid,
  _info jsonb,_offers jsonb,_inventory jsonb,_confirm_empty boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ch public.sales_channels; result jsonb;
begin
  ch:=public.bol_assert_connection(_actor,_channel,_version,_retailer);
  if ch.bol_import_run_id is distinct from _run or ch.bol_import_state<>'running' or ch.bol_import_started_at<now()-interval '30 minutes'
    then raise exception 'Import lease expired or replaced'; end if;
  if _info->>'retailerId' is distinct from _retailer then raise exception 'Retailer mismatch'; end if;
  if jsonb_typeof(_offers) is distinct from 'array' then raise exception 'Invalid snapshot'; end if;
  if jsonb_array_length(_offers)=0 and not coalesce(_confirm_empty,false) then raise exception 'Empty offers require confirmation'; end if;
  if _inventory is not null and jsonb_typeof(_inventory) is distinct from 'array' then raise exception 'Invalid FBB inventory snapshot'; end if;
  if exists(select 1 from jsonb_array_elements(_offers) o where o->>'fulfilmentMethod'='FBB') and
    jsonb_typeof(_inventory) is distinct from 'array' then raise exception 'FBB inventory snapshot required'; end if;
  result:=public.bol_upsert_snapshot(_channel,ch.organization_id,_offers,false);
  if jsonb_typeof(_inventory)='array' then
    delete from public.bol_fbb_inventory where channel_id=_channel;
    insert into public.bol_fbb_inventory(channel_id,organization_id,bsku,ean,regular_stock,graded_stock,title)
      select _channel,ch.organization_id,x->>'bsku',x->>'ean',(x->>'regularStock')::int,(x->>'gradedStock')::int,x->>'title'
      from jsonb_array_elements(_inventory) x;
    update public.sales_channels set bol_fbb_synced_at=now(),bol_fbb_state='synced' where id=_channel;
    result:=result||jsonb_build_object('fbb_items',jsonb_array_length(_inventory));
  else
    -- Account without FBB access: preserve previous observations but report unavailable.
    update public.sales_channels set bol_fbb_state='unavailable' where id=_channel;
  end if;
  update public.sales_channels set last_product_sync_at=now(),last_sync_message=null,bol_import_state='succeeded',
    retailer_name=nullif(_info->>'displayName',''),retailer_info=_info,retailer_synced_at=now() where id=_channel;
  insert into public.audit_log(organization_id,user_id,entity,entity_id,action,new_data)
    values(ch.organization_id,_actor,'sales_channel',_channel::text,'bol_import',result);
  return result;
end $$;

create function public.bol_apply_demo(_actor uuid,_channel uuid,_offers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ch public.sales_channels; result jsonb;
begin
  ch:=public.bol_lock_channel(_actor,_channel);
  if ch.retailer_id is not null or ch.status='connected' or exists(select 1 from public.channel_credentials where channel_id=_channel)
    or exists(select 1 from public.channel_listings where channel_id=_channel and external_offer_id is not null and coalesce(raw->>'demo','false')<>'true')
    then raise exception 'Demo data cannot be imported into a real or previously connected account'; end if;
  result:=public.bol_upsert_snapshot(_channel,ch.organization_id,_offers,true);
  update public.sales_channels set is_demo=true,last_product_sync_at=now() where id=_channel;
  return result;
end $$;

-- Catalog-only changes: never overwrite price/stock/availability with a late detail request.
create function public.bol_apply_catalog_batch(_actor uuid,_channel uuid,_version uuid,_retailer text,_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ch public.sales_channels; r jsonb; pid uuid; n int:=0; failed int:=0; stale int:=0;
begin
  ch:=public.bol_assert_connection(_actor,_channel,_version,_retailer);
  for r in select * from jsonb_array_elements(_rows) loop
    if coalesce((r->>'ok')::boolean,false) then
      update public.channel_listings set title=coalesce(nullif(r->>'title',''),title),
        bol_product_id=coalesce(r->>'bolProductId',bol_product_id),bol_colour=r->>'colour',
        bol_pack=(r->>'pack')::int,bol_contents=r->>'contents',enriched_at=now(),attrs_synced_at=now(),bol_enrichment_error=null
      where id=(r->>'id')::uuid and channel_id=_channel and organization_id=ch.organization_id and active
        and external_ean=r->>'ean' and last_synced_at is not distinct from (r->>'snapshotAt')::timestamptz
      returning product_id into pid;
      if not found then stale:=stale+1; continue; end if;
      if pid is not null then
        update public.products set image_url=coalesce(r->>'imageUrl',image_url),
          name=case when not name_overridden and nullif(r->>'title','') is not null and
            (name like 'EAN %' or name=sku or coalesce((r->>'force')::boolean,false)) then r->>'title' else name end
        where id=pid and organization_id=ch.organization_id and ean=r->>'ean';
      end if;
      n:=n+1;
    else
      update public.channel_listings set enriched_at=null,attrs_synced_at=null,bol_enrichment_error='Catalog read failed; retry'
      where id=(r->>'id')::uuid and channel_id=_channel and organization_id=ch.organization_id and active
        and external_ean=r->>'ean' and last_synced_at is not distinct from (r->>'snapshotAt')::timestamptz;
      if found then failed:=failed+1; else stale:=stale+1; end if;
    end if;
  end loop;
  return jsonb_build_object('processed',n,'failed',failed,'stale',stale);
end $$;

-- PostgreSQL functions default to PUBLIC EXECUTE; explicitly restrict every new helper.
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('bol_lock_channel','bol_store_connection','bol_assert_connection','bol_begin_import',
      'bol_fail_import','bol_upsert_snapshot','bol_apply_snapshot','bol_apply_demo','bol_apply_catalog_batch')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated',f);
    execute format('grant execute on function %s to service_role',f);
  end loop;
  -- Internal writer and lock helpers may only be invoked by the definer RPCs.
  revoke execute on function public.bol_upsert_snapshot(uuid,uuid,jsonb,boolean),
    public.bol_lock_channel(uuid,uuid),public.bol_assert_connection(uuid,uuid,uuid,text) from service_role;
end $$;
