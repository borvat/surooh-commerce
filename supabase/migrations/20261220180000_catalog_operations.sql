-- Mutate each mother, its offers, and the stock recipe as a single unit.
-- Balances never follow a child silently. An old mother's ledger survives.
revoke insert,update,delete on public.mother_products,public.mother_recipe_lines,public.mother_child_offers,
 public.mother_composite_lines,public.mother_activity from authenticated,anon;

alter table public.mother_products add column if not exists weight_grams integer check(weight_grams>=0),
 add column if not exists category text, add column if not exists brand text;
alter table public.mother_stock_ledger add column if not exists actor_id uuid default auth.uid();

create function public.refresh_child_recipe(_child uuid) returns void language plpgsql
security definer set search_path=public as $$
declare c mother_child_offers; m mother_products;
begin
 select * into strict c from mother_child_offers where id=_child;
 if c.mother_id is null then return; end if;
 select * into strict m from mother_products where id=c.mother_id and organization_id=c.organization_id;
 -- These are derived associations only. Existing reservations use their
 -- original immutable snapshots, even after the links change.
 delete from mother_recipe_lines where child_offer_id=c.id;
 if m.kind='standard' then
  insert into mother_recipe_lines values(c.id,m.id,c.pieces_from_mother);
 else
  insert into mother_recipe_lines(child_offer_id,mother_id,qty_per_unit)
   select c.id,component_mother_id,qty_per_unit*c.pieces_from_mother
   from mother_composite_lines where composite_mother_id=m.id and organization_id=m.organization_id;
 end if;
end $$;
revoke all on function public.refresh_child_recipe(uuid) from public,anon,authenticated;

create function public.update_child_recipe() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if tg_op='INSERT' or new.mother_id is distinct from old.mother_id or new.pieces_from_mother<>old.pieces_from_mother then
   perform refresh_child_recipe(new.id);
 end if;
 return new;
end $$;
create trigger update_recipe after insert or update of mother_id,pieces_from_mother on public.mother_child_offers
 for each row execute function public.update_child_recipe();

create function public.catalog_action(_org uuid,_action text,_data jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare
 m mother_products; other mother_products; c mother_child_offers; ref uuid; src uuid;
 changes mother_products; input_name text:=nullif(trim(_data->>'name'),'');
 input_sku text:=nullif(trim(_data->>'sku'),''); qty int:=(_data->>'on_hand')::integer;
 code text:=nullif(trim(_data->>'ean'),''); seller text:=coalesce(nullif(trim(_data->>'seller_account'),''),'يدوي');
 pieces int:=coalesce((_data->>'pieces')::int,1); detail text:=''; prev int:=0; pkg record; src_id uuid;
begin
 if not section_allowed(_org,'المنتجات') or not has_org_role(_org,array['admin','ops']::app_role[]) then
   raise exception 'لا تملك صلاحية تعديل المنتجات'; end if;
 if pieces<1 then raise exception 'عدد القطع يجب أن يكون موجباً'; end if;
 if code is not null and (code !~ '^[0-9]{8,14}$' or code ~ '^0+$') then raise exception 'الباركود غير صالح'; end if;
 if _action in ('create','edit') then
   if input_name is null or input_sku is null then raise exception 'الاسم ومرجع المنتج مطلوبان'; end if;
   changes:=jsonb_populate_record(null::mother_products,_data);
   if changes.supplier_id is not null and not exists(select from suppliers where id=changes.supplier_id and organization_id=_org) then
    raise exception 'التاجر غير موجود في الشركة'; end if;
   if changes.image_url is not null and (length(changes.image_url)>2800000 or changes.image_url !~ '^(https://|data:image/(jpeg|png|webp);base64,)') then raise exception 'صورة غير صالحة'; end if;
 end if;
 if _action='create' then
  insert into mother_products(organization_id,name,sku,on_hand,base_price_cents,purchase_price_cents,supplier_id,
    warehouse_location,color,size_label,image_url,weight_grams,category,brand,reorder_point,shipping_cents,commission_cents)
  values(_org,input_name,input_sku,coalesce(qty,0),changes.base_price_cents,changes.purchase_price_cents,changes.supplier_id,
    changes.warehouse_location,changes.color,changes.size_label,changes.image_url,changes.weight_grams,changes.category,changes.brand,
    coalesce(changes.reorder_point,0),changes.shipping_cents,changes.commission_cents) returning * into m;
  insert into mother_child_offers(organization_id,mother_id,ean,seller_account,child_sku,bol_name,bol_image_url,price_cents,mapping_status)
   values(_org,m.id,code,seller,m.sku,m.name,m.image_url,m.base_price_cents,case when code is null then 'PENDING' else 'CONFIRMED' end)
   returning * into c;
  detail:='تأسيس الأم والعرض';
 else
  -- Sorted locks also serialize opposite transfers and concurrent edits.
  perform 1 from mother_products where organization_id=_org and id in
    ((_data->>'id')::uuid,(_data->>'from_id')::uuid,(_data->>'component_id')::uuid) order by id for update;
  select * into strict m from mother_products where organization_id=_org and id=(_data->>'id')::uuid and status<>'retired';
  prev:=m.on_hand;
  if _data ? 'updated_at' and (_data->>'updated_at')::timestamptz is distinct from m.updated_at then raise exception 'تعدّل السجل. حدّث الصفحة قبل الحفظ'; end if;
  if _action='edit' then
    if m.kind='composite' and coalesce(qty,0)<>0 then raise exception 'رصيد المجمعة محسوب من المكونات'; end if;
    if qty is not null and qty<>m.on_hand and not has_org_role(_org,array['admin']::app_role[]) then raise exception 'تصحيح الكمية عبر الجرد'; end if;
    if m.on_hand=0 and qty>0 and (m.supplier_id is null or m.purchase_price_cents is null) then raise exception 'اربط التاجر وسعر الشراء أولاً'; end if;
    if m.reserved>qty then raise exception 'العدد أقل من الكمية المحجوزة'; end if;
    update mother_products set name=input_name,sku=input_sku,base_price_cents=changes.base_price_cents,
      on_hand=coalesce(qty,on_hand),stock_pending=false,seed_transaction=null,warehouse_location=changes.warehouse_location,
      image_url=changes.image_url,color=changes.color,size_label=changes.size_label,category=changes.category,brand=changes.brand,
      reorder_point=coalesce(changes.reorder_point,reorder_point),shipping_cents=changes.shipping_cents,commission_cents=changes.commission_cents,
      weight_grams=changes.weight_grams,updated_at=now() where id=m.id returning * into m;
    update mother_child_offers set child_sku=input_sku||case when pieces_from_mother=1 then '' else '-X'||pieces_from_mother end
      where mother_id=m.id and organization_id=_org;
    detail:=input_sku;
  elsif _action='status' then
    if (_data->>'status') not in ('active','paused') then raise exception 'حالة غير صالحة'; end if;
    update mother_products set status=_data->>'status',active=(_data->>'status')='active',updated_at=now() where id=m.id;
    detail:=_data->>'status';
  elsif _action='bundle' then
    select * into strict other from mother_products where id=(_data->>'component_id')::uuid and organization_id=_org
      and kind='standard' and status='active' and id<>m.id;
    if m.on_hand<>0 or m.reserved<>0 or exists(select from mother_composite_lines where component_mother_id=m.id) then
       raise exception 'يلزم تسوية رصيد الأم وفك ارتباطها كمكوّن قبل تحويلها إلى مجمعة'; end if;
    update mother_products set kind='composite',shipping_cents=null,commission_cents=null,supplier_id=null,
        stock_pending=false,updated_at=now() where id=m.id;
    insert into mother_composite_lines(organization_id,composite_mother_id,component_mother_id,qty_per_unit)
      values(_org,m.id,other.id,pieces) on conflict(composite_mother_id,component_mother_id) do update set qty_per_unit=excluded.qty_per_unit;
    for pkg in select id from mother_child_offers where mother_id=m.id order by id for update loop
      perform refresh_child_recipe(pkg.id);
    end loop;
    detail:=other.platform_code||' × '||pieces;
  elsif _action='link' and _data->>'child_id' is null then
    if code is null then raise exception 'أدخل الباركود'; end if;
    if exists(select from mother_child_offers where organization_id=_org and ean=code and seller_account=seller) then raise exception 'اختر العرض الموجود للنقل'; end if;
    insert into mother_child_offers(organization_id,mother_id,ean,seller_account,pieces_from_mother,child_sku,price_cents,mapping_status)
      values(_org,m.id,code,seller,pieces,m.sku||case when pieces=1 then '' else '-X'||pieces end,(_data->>'price_cents')::integer,'CONFIRMED') returning * into c;
    detail:=code||' × '||pieces;
  elsif _action in ('link','detach','pause','barcode') then
    select * into strict c from mother_child_offers where id=(_data->>'child_id')::uuid and organization_id=_org for update;
    src_id:=c.mother_id;
    if _action='link' then
      if src_id is distinct from (_data->>'from_id')::uuid then raise exception 'تغيّر الربط، أعد الاختيار'; end if;
      select * into strict other from mother_products where id=src_id and organization_id=_org;
      if src_id<>m.id and coalesce((_data->>'confirm')::boolean,false)=false then raise exception 'تأكيد النقل مطلوب'; end if;
      update mother_child_offers set mother_id=m.id,pieces_from_mother=pieces,
        child_sku=m.sku||case when pieces=1 then '' else '-X'||pieces end,updated_at=now() where id=c.id;
      if src_id<>m.id then
        if not exists(select from mother_child_offers where mother_id=src_id) then
          if other.reserved>0 or exists(select from mother_composite_lines where component_mother_id=src_id) then
           raise exception 'هناك حجز أو بندل مرتبط بالأم السابقة'; end if;
          update mother_products set status='retired',active=false,retired_at=now(),updated_at=now() where id=src_id;
        end if;
        insert into mother_activity(organization_id,mother_id,child_offer_id,event,detail,actor_id)
          values(_org,src_id,c.id,'transfer_out',m.platform_code,auth.uid());
      end if;
      detail:=other.platform_code||' × '||pieces;
    elsif src_id is distinct from m.id then raise exception 'عرض غير تابع لهذه الأم';
    elsif _action='barcode' then
      if code is null or c.source_listing_id is not null or c.mapping_status<>'PENDING' then raise exception 'عرض غير قابل للتعديل'; end if;
      update mother_child_offers set ean=code,mapping_status='CONFIRMED',updated_at=now() where id=c.id;
      detail:=code;
    elsif _action='pause' then
      update mother_child_offers set locally_paused=(_data->>'paused')::boolean,paused=(_data->>'paused')::boolean,updated_at=now() where id=c.id;
      detail:=case when (_data->>'paused')::boolean then 'إيقاف محلي' else 'تفعيل محلي' end;
    else
      insert into mother_products(organization_id,origin_mother_id,sku,name,base_price_cents,image_url)
        values(_org,m.id,m.sku||'-'||left(gen_random_uuid()::text,8),coalesce(c.bol_name,m.name),c.price_cents,c.bol_image_url) returning * into other;
      update mother_child_offers set mother_id=other.id,pieces_from_mother=1,child_sku=other.sku,updated_at=now() where id=c.id;
      insert into mother_activity(organization_id,mother_id,child_offer_id,event,detail,actor_id)
        values(_org,other.id,c.id,'detached_from',m.platform_code,auth.uid());
      detail:=other.platform_code;
      ref:=other.id;
    end if;
  else raise exception 'إجراء غير معروف'; end if;
 end if;
 if prev<>m.on_hand then
   insert into mother_stock_ledger(organization_id,mother_id,event,delta_on_hand,on_hand_after,reserved_after,reason)
     values(_org,m.id,'correction',m.on_hand-prev,m.on_hand,m.reserved,case when _action='create' then 'رصيد افتتاحي' else 'تصحيح موثّق من البطاقة' end);
 end if;
 insert into mother_activity(organization_id,mother_id,child_offer_id,event,detail,actor_id)
   values(_org,m.id,c.id,_action,detail,auth.uid());
 return coalesce(ref,m.id);
end $$;
revoke all on function public.catalog_action(uuid,text,jsonb) from public,anon;
grant execute on function public.catalog_action(uuid,text,jsonb) to authenticated;
