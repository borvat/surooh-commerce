-- A listing supplies observations, not the current physical balance. A
-- transaction may seed several FBR rows for a new product in either order.
alter table public.mother_products
  add column if not exists seed_transaction bigint,
  add column if not exists seed_quantity integer,
  add column if not exists stock_pending boolean not null default false;
alter table public.mother_child_offers alter column ean drop not null;
alter table public.mother_child_offers add column if not exists locally_paused boolean not null default false;
alter table public.mother_child_offers add constraint mother_pending_without_ean
  check (ean is not null or (mapping_status='PENDING' and source_listing_id is null)) not valid;

create or replace function public.ensure_bol_mother_child(_listing_id uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare
  l channel_listings; ch sales_channels; p products; m mother_products; kid mother_child_offers;
  seller text; code text; candidate text; official int; price int; created boolean:=false;
begin
  select * into l from channel_listings where id=_listing_id;
  if l.product_id is null then return null; end if;
  if not has_org_role(l.organization_id,array['admin']::app_role[]) then raise exception 'Only admins can import'; end if;
  select * into ch from sales_channels where id=l.channel_id and organization_id=l.organization_id;
  select * into p from products where id=l.product_id and organization_id=l.organization_id for update;
  if p.id is null or ch.id is null or ch.is_demo or p.is_demo or l.raw->>'demo'='true' then return null; end if;
  code:=regexp_replace(coalesce(l.external_ean,p.ean,''),'\D','','g');
  if code !~ '^[0-9]{8,14}$' then return null; end if;
  seller:=coalesce(nullif(trim(ch.account_label),''),nullif(trim(ch.name),''),ch.code);
  price:=round(l.unit_price*100)::integer;

  -- Resolve the actual child first. A transfer is authoritative even when
  -- the original mother still holds the listing's source_product_id.
  select * into kid from mother_child_offers
    where organization_id=l.organization_id and
      (source_listing_id=l.id or (source_listing_id is null and seller_account=seller and
        (bol_offer_id=l.external_offer_id or (ean=code and bol_offer_id is null))))
    order by (source_listing_id is not null) desc,(bol_offer_id is not null) desc,id
    limit 1 for update;
  if kid.mother_id is not null then
    select * into m from mother_products where id=kid.mother_id and organization_id=l.organization_id for update;
    if not found or m.status='retired' then raise exception 'يجب مراجعة ربط العرض بأمية نشطة'; end if;
  else
    select * into m from mother_products where organization_id=l.organization_id and source_product_id=p.id for update;
    if m.status='retired' then return null; end if;
  end if;
  select max(coalesce(bol_corrected_stock,bol_stock)) into official
    from channel_listings v join sales_channels h on h.id=v.channel_id and h.organization_id=v.organization_id
    where v.organization_id=l.organization_id and v.product_id=p.id and v.active and h.active and h.provider='bol'
      and not h.is_demo and v.fulfillment_method='FBR' and (v.raw->>'demo') is distinct from 'true';
  if m.id is null then
    candidate:=p.sku;
    if exists(select from mother_products where organization_id=l.organization_id and sku=candidate) then
      candidate:=candidate||'-'||left(p.id::text,8);
    end if;
    insert into mother_products(organization_id,sku,name,image_url,on_hand,base_price_cents,source_product_id,
      seed_transaction,seed_quantity,stock_pending)
    values(l.organization_id,candidate,coalesce(nullif(trim(l.title),''),p.name),p.image_url,
      coalesce(official,0),price,p.id,txid_current(),official,official is null)
      returning * into m;
    created:=true;
  elsif m.kind='standard' and m.source_product_id=p.id then
    if official is not null and m.reserved=0 and
      ((m.stock_pending and m.on_hand=0) or (kid.id is null and m.seed_transaction=txid_current() and m.seed_quantity=m.on_hand and official>m.on_hand)) then
      update mother_products set on_hand=official, seed_quantity=official,
        seed_transaction=txid_current(),stock_pending=false where id=m.id;
    end if;
    update mother_products set base_price_cents=coalesce(base_price_cents,price),
      image_url=coalesce(image_url,p.image_url),
      name=case when name like 'EAN %' or name=sku then coalesce(nullif(trim(l.title),''),p.name,name) else name end
      where id=m.id;
  end if;
  if kid.id is null then
    insert into mother_child_offers(organization_id,mother_id,channel_id,source_listing_id,ean,bol_offer_id,
      seller_account,store_name,fulfillment,mapping_status,paused,child_sku,bol_name,bol_image_url,price_cents)
    values(l.organization_id,m.id,ch.id,l.id,code,l.external_offer_id,seller,seller,
      case when l.fulfillment_method='FBB' then 'FBB' else 'FBR' end,'CONFIRMED',not l.active or l.for_sale is false,
      m.sku,coalesce(nullif(trim(l.title),''),p.name),p.image_url,price) returning * into kid;
    insert into mother_recipe_lines(child_offer_id,mother_id,qty_per_unit) values(kid.id,m.id,1)
      on conflict do nothing;
  else
    update mother_child_offers set channel_id=ch.id,source_listing_id=l.id,mother_id=m.id,ean=code,
      bol_offer_id=l.external_offer_id,seller_account=seller,store_name=seller,
      fulfillment=case when l.fulfillment_method='FBB' then 'FBB' else 'FBR' end,
      paused=locally_paused or not l.active or l.for_sale is false,
      bol_name=coalesce(nullif(trim(l.title),''),bol_name,p.name),
      bol_image_url=coalesce(p.image_url,bol_image_url),price_cents=coalesce(price,price_cents),
      updated_at=now() where id=kid.id;
  end if;
  if created then
    insert into mother_activity(organization_id,mother_id,child_offer_id,event,detail,actor_id)
      values(l.organization_id,m.id,kid.id,'create_from_bol','تأسيس الأم من العرض الرسمي',auth.uid());
  end if;
  return m.id;
end $$;

-- Keep the existing merge's reservation/reference/ledger rules. Move a
-- sole balance per warehouse before the old routine retires its source.
alter function public.merge_products(uuid,uuid[],integer,boolean,text) rename to merge_product_records;
revoke all on function public.merge_product_records(uuid,uuid[],integer,boolean,text) from public,anon,authenticated,service_role;
create function public.merge_products(_target uuid,_sources uuid[],_stock_value integer default null,
  _keep_target boolean default false,_master_reference text default null)
returns void language plpgsql security definer set search_path=public as $$
declare t products; r record; source_id uuid; cnt integer; ids uuid[]:=array_append(_sources,_target);
begin
  perform 1 from products where id=any(ids) order by id for update;
  select * into strict t from products where id=_target;
  if not has_org_role(t.organization_id,array['admin']::app_role[]) or exists (
    select from unnest(ids) x where not exists(select from products where id=x and organization_id=t.organization_id and archived_at is null)
  ) then raise exception 'غير مسموح'; end if;
  perform 1 from component_stock where component_id in (select stock_component_id from products where id=any(ids))
    order by component_id,warehouse_id for update;
  select count(distinct p.id) into cnt from products p join component_stock s on s.component_id=p.stock_component_id
    where p.id=any(ids) and s.physical_qty<>0;
  if cnt=1 and _stock_value is null and not coalesce(_keep_target,false) then
    select p.stock_component_id into source_id from products p join component_stock s on s.component_id=p.stock_component_id
      where p.id=any(ids) and p.id<>_target and s.physical_qty<>0 limit 1;
    if source_id is not null then
      if t.stock_component_id is null then t.stock_component_id:=set_product_as_stock_item(_target); end if;
      for r in select * from component_stock where component_id=source_id and physical_qty<>0 loop
        if r.reserved_qty>0 then raise exception 'يوجد حجز مفتوح'; end if;
        perform _apply_stock(source_id,r.warehouse_id,'adjustment',-r.physical_qty,0,'نقل الرصيد عند الربط','MERGE',null,auth.uid());
        perform _apply_stock(t.stock_component_id,r.warehouse_id,'adjustment',r.physical_qty,0,'استلام الرصيد عند الربط','MERGE',null,auth.uid());
      end loop;
    end if;
  end if;
  perform merge_product_records(_target,_sources,_stock_value,coalesce(_keep_target,false),_master_reference);
end $$;
revoke all on function public.merge_products(uuid,uuid[],integer,boolean,text) from public,anon;
grant execute on function public.merge_products(uuid,uuid[],integer,boolean,text) to authenticated;
