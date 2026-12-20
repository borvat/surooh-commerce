-- A supplier price, purchase proposal, invoice, physical receipt and
-- record of an earlier payment are distinct business events. None of these
-- RPCs contacts a supplier, financial service or external sales channel.
alter table public.suppliers
 add column contact_name text, add column city text, add column category text,
 add column code bigint generated always as identity;
alter table public.supplier_product_prices add column invoice_id uuid references public.supplier_invoices,
 add column stocked_at timestamptz, add column recorded_by uuid default auth.uid();
alter table public.supplier_invoices add column purchase_id uuid references public.purchase_orders,
 add column recorded_by uuid default auth.uid(), add column received_at timestamptz;
create unique index supplier_po_invoice on public.supplier_invoices(purchase_id) where purchase_id is not null;
create unique index unique_invoice_items on public.supplier_product_prices(invoice_id,mother_id) where invoice_id is not null;
create table public.supplier_attachments(
 invoice_id uuid primary key references public.supplier_invoices, organization_id uuid not null references public.organizations,
 data_url text not null check(length(data_url)<=2800000 and data_url ~ '^data:(application/pdf|image/(png|jpeg)|text/csv);base64,[A-Za-z0-9+/]+=*$')
);
alter table public.supplier_attachments enable row level security;
revoke all on public.supplier_attachments from public,anon,authenticated;
grant select on public.supplier_attachments to authenticated;
create policy read_attachment on public.supplier_attachments for select to authenticated
 using (section_allowed(organization_id,'التجار') and has_org_role(organization_id,array['admin','purchasing','accounting']::app_role[]));
revoke insert,update,delete on public.suppliers,public.supplier_product_prices, public.supplier_invoices,public.supplier_payments
 from authenticated,anon;
-- Preserve the separate component procurement workflow.
create policy component_po_insert on public.purchase_orders as restrictive for insert to authenticated with check(mother_id is null);
create policy component_po_update on public.purchase_orders as restrictive for update to authenticated using(mother_id is null) with check(mother_id is null);
create policy component_po_delete on public.purchase_orders as restrictive for delete to authenticated using(mother_id is null);

create function public.supplier_action(_org uuid,_event text,_data jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare
 rid uuid:=(_data->>'request_id')::uuid; result uuid; sid uuid:=(_data->>'supplier_id')::uuid;
 p suppliers; supplier suppliers; bill supplier_invoices; po purchase_orders; m mother_products; price supplier_product_prices;
 attached boolean:=nullif(_data->>'attachment','') is not null;
 qty integer; cents integer; n integer:=0; row_data jsonb; bill_lines jsonb:='[]'; cost bigint:=0; method text;
 ref text:=nullif(trim(_data->>'reference'),''); po_id uuid:=(_data->>'purchase_id')::uuid; wh uuid;
begin
 if rid is null or not section_allowed(_org,'التجار') or
   not (has_org_role(_org,array['admin','purchasing']::app_role[]) or
      (_event in ('invoice','payment') and has_org_role(_org,array['accounting']::app_role[])) or
      (_event in ('link','order') and has_org_role(_org,array['ops']::app_role[]))) then
    raise exception 'غير مسموح بإجراء هذه العملية'; end if;
 result:=commerce_receipt(_org,'supplier.'||_event,rid);
 if result is not null then return result; end if;
 if sid is not null then
   select * into strict supplier from suppliers where id=sid and organization_id=_org and active for update;
 elsif _event<>'supplier' then raise exception 'اختر التاجر';
 end if;
 if _event='supplier' then
   p:=jsonb_populate_record(supplier,_data);
   if nullif(trim(p.name),'') is null or (p.email is not null and p.email!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
     then raise exception 'تحقق من الاسم والبريد'; end if;
   if sid is null then
    insert into suppliers(organization_id,name,email,phone,contact_name,address,category,city,country,vat_number,payment_terms,lead_time_days)
    values(_org,trim(p.name),p.email,p.phone,p.contact_name,p.address,p.category,p.city,p.country,p.vat_number,p.payment_terms,p.lead_time_days) returning id into result;
   else
    update suppliers set name=trim(p.name),email=p.email,phone=p.phone,contact_name=p.contact_name,address=p.address,category=p.category,
     city=p.city,country=p.country,vat_number=p.vat_number,payment_terms=p.payment_terms,lead_time_days=p.lead_time_days where id=sid returning id into result;
   end if;
 elsif _event in ('order','link','invoice') then
   if _event='invoice' then
     if ref is null or length(ref)>100 then raise exception 'أدخل رقم فاتورة صالحًا'; end if;
     if po_id is not null then
       select * into strict po from purchase_orders where organization_id=_org and supplier_id=sid and id=po_id
        and mother_id is not null and status='draft' for update;
     end if;
     if exists(select from supplier_invoices where organization_id=_org and supplier_id=sid and lower(invoice_number)=lower(ref)) then
       raise exception 'الفاتورة مسجلة لهذا التاجر'; end if;
     insert into supplier_invoices(organization_id,supplier_id,invoice_number,source,file_name,due_date,purchase_id)
      values(_org,sid,ref,case when attached then 'upload' else 'manual' end,case when attached then left(_data->>'file_name',200) end,(_data->>'due_date')::date,po_id)
      returning * into bill;
     if attached then
       if nullif(bill.file_name,'') is null then raise exception 'اسم الملف مطلوب'; end if;
       insert into supplier_attachments(invoice_id,organization_id,data_url) values(bill.id,_org,_data->>'attachment');
     end if;
   end if;
   for row_data in select * from jsonb_array_elements(_data->'lines') x order by x->>'mother_id' loop
     n:=n+1;
     if n>100 or (n>1 and (_event<>'invoice' or po_id is not null)) then raise exception 'عدد بنود غير صالح'; end if;
     select * into strict m from mother_products where id=(row_data->>'mother_id')::uuid and organization_id=_org
       and kind='standard' and status<>'retired' for update;
     qty:=(row_data->>'quantity')::int; cents:=(row_data->>'unit_price_cents')::int; method:=row_data->>'shipping_type';
     if coalesce(qty,-1)<(case when _event='link' then 0 else 1 end) or coalesce(cents,0)<=0 or
       coalesce(method,'') not in ('pakket','brievenbus') then raise exception 'تحقق من الكمية وسعر القطعة وطريقة التغليف'; end if;
     if po_id is not null and (po.mother_id<>m.id or po.quantity<>qty) then raise exception 'الطلب لا يطابق المنتج والكمية'; end if;
     cost:=cost+qty::bigint*cents;
     if _event='order' then
       select id into wh from warehouses where organization_id=_org and active order by is_default desc,id limit 1;
       if wh is null then raise exception 'يلزم مستودع للشركة'; end if;
       insert into purchase_orders(organization_id,supplier_id,warehouse_id,reference,expected_at,created_by,mother_id,quantity,unit_price_cents)
         values(_org,sid,wh,coalesce(ref,'PO-'||upper(left(rid::text,10))),(_data->>'expected_at')::date,auth.uid(),m.id,qty,cents)
         returning id into result;
     else
       insert into supplier_product_prices(organization_id,supplier_id,mother_id,quantity,unit_price_cents,shipping_type,invoice_id)
         values(_org,sid,m.id,qty,cents,method,bill.id) returning id into result;
       update mother_products set purchase_price_cents=cents,supplier_id=sid,updated_at=now() where id=m.id;
       bill_lines:=bill_lines||jsonb_build_object('mother_id',m.id,'name',m.name,'sku',m.sku,'quantity',qty,'unit_price_cents',cents,'shipping_type',method);
     end if;
     insert into mother_activity(organization_id,mother_id,event,detail,actor_id)
       values(_org,m.id,'supplier.'||_event,concat_ws(' · ',supplier.name,ref,qty||' × '||(cents/100.0)::numeric(14,2)||' €'),auth.uid());
   end loop;
   if n=0 then raise exception 'أضف بندًا واحدًا على الأقل'; end if;
   if _event='invoice' then
     if cost is distinct from (_data->>'total_cents')::bigint then raise exception 'إجمالي الفاتورة لا يطابق بنودها'; end if;
     update supplier_invoices set lines=bill_lines,total_cents=cost where id=bill.id;
     result:=bill.id;
   end if;
 elsif _event in ('payment','receive') then
   select * into strict bill from supplier_invoices where organization_id=_org and supplier_id=sid
     and id=(_data->>'invoice_id')::uuid for update;
   if _event='payment' then
     cents:=(_data->>'amount_cents')::int;
     if coalesce(cents,0)<=0 or cents>bill.total_cents-bill.paid_cents then raise exception 'مبلغ الدفعة غير صالح أو أكبر من المتبقي'; end if;
     if (_data->>'paid_at')::date>(now() at time zone 'Europe/Amsterdam')::date then raise exception 'لا يمكن توثيق دفعة مستقبلية'; end if;
     insert into supplier_payments(organization_id,supplier_id,invoice_id,amount_cents,paid_at,note)
      values(_org,sid,bill.id,cents,coalesce((_data->>'paid_at')::date,(now() at time zone 'Europe/Amsterdam')::date),_data->>'note')
      returning id into result;
     update supplier_invoices set paid_cents=paid_cents+cents where id=bill.id;
   else
     if bill.received_at is not null then return bill.id; end if;
     if _data->>'confirm' is distinct from 'true' then raise exception 'تأكيد استلام البضاعة مطلوب'; end if;
     for price in select * from supplier_product_prices where organization_id=_org and supplier_id=sid and invoice_id=bill.id order by mother_id for update loop
       update mother_products set on_hand=on_hand+price.quantity,stock_pending=false,seed_transaction=null,updated_at=now()
         where id=price.mother_id and organization_id=_org and status<>'retired' and kind='standard' returning * into strict m;
       insert into mother_stock_ledger(organization_id,mother_id,event,delta_on_hand,on_hand_after,reserved_after,reason)
          values(_org,m.id,'restock',price.quantity,m.on_hand,m.reserved,'استلام فاتورة '||bill.invoice_number);
       insert into mother_activity(organization_id,mother_id,event,detail,actor_id)
          values(_org,m.id,'receipt',supplier.name||' · '||bill.invoice_number||' · +'||price.quantity,auth.uid());
       update supplier_product_prices set stocked_at=now() where id=price.id;
       n:=n+1;
     end loop;
     if n=0 then raise exception 'لا توجد بنود مخزنية مؤكدة لهذه الفاتورة'; end if;
     update supplier_invoices set received_at=now() where id=bill.id;
     update purchase_orders set status='received',updated_at=now() where id=bill.purchase_id and organization_id=_org;
     result:=bill.id;
   end if;
 else raise exception 'عملية تاجر غير معروفة'; end if;
 insert into audit_log(organization_id,user_id,entity,entity_id,action)
   values(_org,auth.uid(),'supplier',result::text,_event);
 return commerce_receipt(_org,'supplier.'||_event,rid,result);
end $$;
revoke all on function public.supplier_action(uuid,text,jsonb) from public,anon;
grant execute on function public.supplier_action(uuid,text,jsonb) to authenticated;
