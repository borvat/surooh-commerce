-- IBBO official bol data -> mothers + children, and service-role sync fix.
--
-- Root cause of "permission denied for function upsert_bol_offers" on manual
-- sync: syncChannelNow runs with the service role, but the bol RPCs were
-- granted to `authenticated` only (public execute was revoked). has_org_role
-- already accepts the service role (20261220060000); the missing piece was
-- the EXECUTE grant. Granted below for every RPC the sync engine calls.
--
-- Study rule: every product that is not a child IS a mother; mother + child
-- are created together, the mother first mirrors the child (name / image /
-- price / official bol stock), then the child mirrors the mother while its
-- bol name/image stay fixed. One mother per imported product (grouped by
-- EAN in `products`), one child per bol offer. No demo/fake rows: demo
-- channels and demo offers are skipped. bol writes are untouched
-- (stock-only kill switch stays in code).

alter table public.mother_products
  add column if not exists source_product_id uuid
    references public.products(id) on delete set null;
create unique index if not exists mother_products_source_product_uniq
  on public.mother_products(organization_id, source_product_id)
  where source_product_id is not null;

alter table public.mother_child_offers
  add column if not exists source_listing_id uuid
    references public.channel_listings(id) on delete set null,
  add column if not exists channel_id uuid
    references public.sales_channels(id) on delete set null;
create unique index if not exists mother_child_source_listing_uniq
  on public.mother_child_offers(source_listing_id)
  where source_listing_id is not null;
create index if not exists mother_child_channel_idx
  on public.mother_child_offers(channel_id);

-- One child per bol OFFER, not per EAN+account: the same EAN can carry
-- several offers on one account (FBR + FBB, duplicates). The old unique
-- (organization_id, ean, seller_account) would block 1000 offers -> 413
-- products from becoming 413 mothers with 1000 children.
alter table public.mother_child_offers
  drop constraint if exists mother_child_offers_organization_id_ean_seller_account_key;
create unique index if not exists mother_child_offer_uniq
  on public.mother_child_offers(organization_id, seller_account, bol_offer_id)
  where bol_offer_id is not null;
create unique index if not exists mother_child_manual_uniq
  on public.mother_child_offers(organization_id, ean, seller_account)
  where bol_offer_id is null;

-- Ensure mother + child exist for one imported bol listing (idempotent).
create or replace function public.ensure_bol_mother_child(_listing_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  _l public.channel_listings;
  _p public.products;
  _ch public.sales_channels;
  _mother public.mother_products;
  _child_id uuid;
  _seller text;
  _ean text;
  _sku text;
  _stock integer;
  _price_cents integer;
  _created boolean := false;
begin
  select * into _l from public.channel_listings where id = _listing_id;
  if not found or _l.product_id is null then return null; end if;
  -- API callers need owner/admin (service role passes via has_org_role);
  -- the migration session itself (postgres) runs the backfill below.
  if session_user not in ('postgres', 'supabase_admin')
     and not public.has_org_role(_l.organization_id, array['owner','admin']::public.app_role[]) then
    raise exception 'Only admins can import';
  end if;
  select * into _ch from public.sales_channels where id = _l.channel_id;
  select * into _p from public.products where id = _l.product_id;
  if not found then return null; end if;
  -- Official data only: never build mothers from demo channels/offers.
  if coalesce(_ch.is_demo, false) or coalesce(_p.is_demo, false)
     or (_l.raw->>'demo') = 'true' then
    return null;
  end if;
  _ean := nullif(regexp_replace(coalesce(_l.external_ean, _p.ean, ''), '\D', '', 'g'), '');
  if _ean is null or _ean !~ '^[0-9]{8,14}$' then return null; end if;
  -- sales_channels has no store_name column on staging (20261220060000
  -- was applied adapted without it); use only columns that exist there.
  _seller := coalesce(nullif(btrim(coalesce(_ch.account_label, '')), ''),
                      nullif(btrim(coalesce(_ch.name, '')), ''),
                      _ch.code);
  _price_cents := case when _l.unit_price is null then null
                       else round(_l.unit_price * 100)::integer end;
  -- Official mother quantity: the same pool is repeated on duplicate
  -- offers, so take the max FBR stock for the product, never the sum.
  -- FBB/LVB stock is bol-managed and never becomes mother stock.
  select max(coalesce(bol_corrected_stock, bol_stock)) into _stock
    from public.channel_listings
   where product_id = _p.id and active and fulfillment_method = 'FBR';

  select * into _mother from public.mother_products
   where organization_id = _l.organization_id and source_product_id = _p.id;
  if not found then
    -- Adopt an existing unlinked mother with the same SKU, else create
    -- mother + child together; the mother mirrors the child first.
    select * into _mother from public.mother_products
     where organization_id = _l.organization_id and sku = _p.sku
       and source_product_id is null;
    if found then
      update public.mother_products set source_product_id = _p.id, updated_at = now()
       where id = _mother.id returning * into _mother;
    else
      _sku := _p.sku;
      if exists (select 1 from public.mother_products
                  where organization_id = _l.organization_id and sku = _sku) then
        _sku := _sku || '-' || substr(md5(_p.id::text), 1, 6);
      end if;
      insert into public.mother_products(
        organization_id, sku, name, image_url, on_hand, base_price_cents,
        source_product_id, kind, status, active)
      values (
        _l.organization_id, _sku,
        coalesce(nullif(btrim(coalesce(_l.title, '')), ''), _p.name),
        _p.image_url, coalesce(_stock, 0), _price_cents,
        _p.id, 'standard', 'active', true)
      returning * into _mother;
      _created := true;
    end if;
  end if;

  -- Mirror official bol stock/price/name/image onto the mother without
  -- wiping reserved units or an edited base price.
  update public.mother_products set
    on_hand = case when _stock is null then on_hand
                   else greatest(_stock, reserved) end,
    base_price_cents = coalesce(base_price_cents, _price_cents),
    image_url = coalesce(image_url, _p.image_url),
    name = case when name like 'EAN %' or name = sku
                then coalesce(nullif(btrim(coalesce(_l.title, '')), ''), _p.name, name)
                else name end,
    updated_at = now()
  where id = _mother.id and kind = 'standard'
  returning * into _mother;

  select id into _child_id from public.mother_child_offers
   where source_listing_id = _l.id;
  if _child_id is null then
    select id into _child_id from public.mother_child_offers
     where organization_id = _l.organization_id
       and seller_account = _seller
       and bol_offer_id = _l.external_offer_id;
  end if;
  if _child_id is null then
    -- Adopt a manual child for this EAN+account that has no offer yet.
    select id into _child_id from public.mother_child_offers
     where organization_id = _l.organization_id and ean = _ean
       and seller_account = _seller and bol_offer_id is null
       and source_listing_id is null
     limit 1;
  end if;

  if _child_id is null then
    insert into public.mother_child_offers(
      organization_id, mother_id, channel, channel_id, source_listing_id,
      ean, bol_offer_id, seller_account, store_name, fulfillment,
      mapping_status, paused, pieces_from_mother, child_sku,
      bol_name, bol_image_url, price_cents)
    values (
      _l.organization_id, _mother.id, 'bol', _l.channel_id, _l.id,
      _ean, _l.external_offer_id, _seller, _seller,
      case when _l.fulfillment_method = 'FBB' then 'FBB' else 'FBR' end,
      'CONFIRMED', not _l.active or coalesce(_l.for_sale, true) = false,
      1, _mother.sku,
      coalesce(nullif(btrim(coalesce(_l.title, '')), ''), _p.name),
      _p.image_url, _price_cents)
    returning id into _child_id;
  else
    update public.mother_child_offers set
      mother_id = _mother.id,
      channel_id = _l.channel_id,
      source_listing_id = _l.id,
      ean = _ean,
      bol_offer_id = _l.external_offer_id,
      seller_account = _seller,
      store_name = _seller,
      fulfillment = case when _l.fulfillment_method = 'FBB' then 'FBB' else 'FBR' end,
      mapping_status = 'CONFIRMED',
      paused = not _l.active or coalesce(_l.for_sale, true) = false,
      pieces_from_mother = 1,
      child_sku = _mother.sku,
      bol_name = coalesce(nullif(btrim(coalesce(_l.title, '')), ''), bol_name, _p.name),
      bol_image_url = coalesce(_p.image_url, bol_image_url),
      price_cents = coalesce(_price_cents, price_cents),
      updated_at = now()
    where id = _child_id;
  end if;

  insert into public.mother_recipe_lines(child_offer_id, mother_id, qty_per_unit)
  values (_child_id, _mother.id, 1)
  on conflict (child_offer_id, mother_id) do update set qty_per_unit = 1;

  if _created then
    insert into public.mother_activity(
      organization_id, mother_id, child_offer_id, event, detail)
    values (_l.organization_id, _mother.id, _child_id, 'create_from_bol',
            'أم وولد أُنشئا معاً من عرض bol الرسمي ' || coalesce(_l.external_offer_id, ''));
  end if;
  return _mother.id;
end $$;

-- Latest upsert_bol_offers + mother/child creation per offer.
create or replace function public.upsert_bol_offers(_channel_id uuid, _offers jsonb, _full boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare _org uuid; _o jsonb; _pid uuid; _ean text; _sku text; _n int := 0; _new int := 0; _ids text[] := '{}';
  _fm public.fulfillment_method; _title text; _ref text; _label text; _listing_id uuid; _mothers int := 0;
begin
  select organization_id into _org from public.sales_channels where id = _channel_id;
  if _org is null then raise exception 'Account not found'; end if;
  if not public.has_org_role(_org, array['admin']::public.app_role[]) then raise exception 'Only admins can import'; end if;
  for _o in select * from jsonb_array_elements(_offers) loop
    if coalesce(_o->>'offerId','') = '' then continue; end if;
    _ean := nullif(regexp_replace(coalesce(_o->>'ean',''), '\D', '', 'g'), '');
    _fm := case when upper(coalesce(_o->>'fulfilmentMethod','FBR')) in ('FBB','LVB') then 'FBB' else 'FBR' end;
    _title := nullif(btrim(coalesce(_o->>'title','')), '');
    _ref := nullif(btrim(regexp_replace(coalesce(_o->>'reference',''), '^@\s*', '')), '');
    _label := coalesce(_title, _ref, 'EAN ' || coalesce(_ean, _o->>'offerId'));
    _pid := null;
    if _ean is not null then select id into _pid from public.products where organization_id = _org and ean = _ean limit 1; end if;
    if _pid is null then
      _sku := coalesce(nullif(_o->>'reference',''), 'BOL-' || coalesce(_ean, _o->>'offerId'));
      if exists (select 1 from public.products where organization_id = _org and sku = _sku) then
        _sku := _sku || '-' || substr(md5(_o->>'offerId'), 1, 4); end if;
      insert into public.products(organization_id, sku, name, ean, product_type, is_demo)
        values (_org, _sku, _label, case when _ean ~ '^\d{8,14}$' then _ean end, 'SIMPLE', coalesce((_o->>'demo')::boolean,false))
        returning id into _pid;
      _new := _new + 1;
    else
      update public.products set name = _label where id = _pid and (name like 'EAN %' or name = sku) and _label not like 'EAN %';
    end if;
    insert into public.channel_listings(channel_id, organization_id, product_id, external_offer_id, external_ean, reference, title,
        fulfillment_method, inventory_owner, bol_stock, bol_corrected_stock, for_sale, countries, remote_modified_at, raw,
        mapping_status, active, last_synced_at)
      values (_channel_id, _org, _pid, _o->>'offerId', _ean, nullif(_o->>'reference',''), _title,
        _fm, case when _fm = 'FBB' then 'BOL' else 'INTERNAL' end::public.inventory_owner,
        nullif(_o->>'stock','')::int, nullif(_o->>'correctedStock','')::int,
        case when _o ? 'forSale' then (_o->>'forSale')::boolean end,
        case when jsonb_typeof(_o->'countries') = 'array' then array(select jsonb_array_elements_text(_o->'countries')) end,
        nullif(_o->>'modifiedAt','')::timestamptz, _o, 'SUGGESTED', true, now())
    on conflict (channel_id, external_offer_id) where external_offer_id is not null do update set
      external_ean = excluded.external_ean, reference = excluded.reference, title = coalesce(excluded.title, channel_listings.title),
      fulfillment_method = excluded.fulfillment_method, inventory_owner = excluded.inventory_owner,
      bol_stock = excluded.bol_stock, bol_corrected_stock = excluded.bol_corrected_stock, for_sale = excluded.for_sale,
      countries = coalesce(excluded.countries, channel_listings.countries),
      remote_modified_at = excluded.remote_modified_at, raw = excluded.raw,
      active = true, last_synced_at = now(),
      product_id = coalesce(channel_listings.product_id, excluded.product_id),
      mapping_status = case when channel_listings.mapping_status = 'UNMAPPED' then 'SUGGESTED' else channel_listings.mapping_status end
    returning id into _listing_id;
    -- Every official product is a mother; mother + child together.
    if public.ensure_bol_mother_child(_listing_id) is not null then
      _mothers := _mothers + 1;
    end if;
    _ids := _ids || (_o->>'offerId');
    _n := _n + 1;
  end loop;
  if _full then
    update public.channel_listings set active = false where channel_id = _channel_id and external_offer_id is not null and not (external_offer_id = any(_ids));
    update public.mother_child_offers co set paused = true, updated_at = now()
      from public.channel_listings l
     where co.source_listing_id = l.id and l.channel_id = _channel_id and not l.active;
  end if;
  update public.sales_channels set last_product_sync_at = now(), last_sync_message = null where id = _channel_id;
  return jsonb_build_object(
    'imported', _n, 'new_products', _new, 'mothers_linked', _mothers,
    'needs_review', (select count(*) from public.channel_listings where channel_id = _channel_id and active and mapping_status <> 'CONFIRMED'),
    'bundles', (select count(distinct l.product_id) from public.channel_listings l join public.products p on p.id = l.product_id where l.channel_id = _channel_id and l.active and p.product_type = 'BUNDLE'));
end $$;

-- Latest apply_bol_enrichment + mother/child refresh (official name/image/
-- price/stock land on the mother and child too).
create or replace function public.apply_bol_enrichment(_channel_id uuid, _rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare _org uuid; _r jsonb; _n int := 0; _pid uuid; _title text; _img text; _listing_id uuid;
begin
  select organization_id into _org from public.sales_channels where id = _channel_id;
  if _org is null then raise exception 'Account not found'; end if;
  if not public.has_org_role(_org, array['admin']::public.app_role[]) then raise exception 'Only admins'; end if;
  for _r in select * from jsonb_array_elements(coalesce(_rows,'[]'::jsonb)) loop
    _title := nullif(btrim(coalesce(_r->>'title','')), '');
    _img := nullif(_r->>'imageUrl','');
    _listing_id := null;
    update public.channel_listings set
      title = coalesce(_title, title),
      unit_price = coalesce(nullif(_r->>'unitPrice','')::numeric, unit_price),
      condition = coalesce(nullif(_r->>'condition',''), condition),
      bol_stock = coalesce(nullif(_r->>'stock','')::int, bol_stock),
      bol_corrected_stock = coalesce(nullif(_r->>'correctedStock','')::int, bol_corrected_stock),
      for_sale = coalesce(case when _r ? 'forSale' then (_r->>'forSale')::boolean end, for_sale),
      countries = coalesce(case when jsonb_typeof(_r->'countries') = 'array'
        then array(select jsonb_array_elements_text(_r->'countries')) end, countries),
      bol_product_id = coalesce(case when (_r->>'bolProductId') ~ '^\d+$' then _r->>'bolProductId' end, bol_product_id),
      enriched_at = now()
    where channel_id = _channel_id and external_offer_id = _r->>'offerId'
    returning product_id, id into _pid, _listing_id;
    if _pid is not null then
      update public.products set
        name = case when not name_overridden and _title is not null and (name like 'EAN %' or name = sku or _r->>'force' = 'true') then _title else name end,
        image_url = coalesce(_img, image_url)
      where id = _pid and organization_id = _org;
    end if;
    if _listing_id is not null then
      perform public.ensure_bol_mother_child(_listing_id);
    end if;
    _n := _n + 1;
  end loop;
  return _n;
end $$;

-- The sync engine calls these RPCs with the service role: grant EXECUTE
-- (has_org_role already accepts the service role explicitly).
do $$ declare f text; begin
  foreach f in array array[
    'upsert_bol_offers(uuid,jsonb,boolean)',
    'set_channel_retailer(uuid,jsonb)',
    'apply_bol_enrichment(uuid,jsonb)',
    'ensure_bol_mother_child(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- Backfill already-pulled official offers (IBBO: 1000 offers / 413
-- products) so mothers + children exist without waiting for a re-sync.
-- Runs as the migration role (postgres session_user bypass in
-- ensure_bol_mother_child); API callers still need owner/admin/service.
do $$ declare _id uuid; begin
  for _id in
    select l.id from public.channel_listings l
    join public.sales_channels ch on ch.id = l.channel_id
    join public.products p on p.id = l.product_id
    where l.external_offer_id is not null
      and not coalesce(ch.is_demo, false)
      and not coalesce(p.is_demo, false)
      and (l.raw->>'demo') is distinct from 'true'
    order by l.created_at, l.id
  loop
    perform public.ensure_bol_mother_child(_id);
  end loop;
end $$;
