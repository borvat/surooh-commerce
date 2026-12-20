begin;
set local request.jwt.claims to '{"role":"authenticated","sub":"24000000-0000-4000-8000-000000000001"}';
insert into organizations(id,name,slug) values ('24000000-0000-4000-8000-000000000010','Test business','test-traders');
insert into organization_members(organization_id,user_id,role) values('24000000-0000-4000-8000-000000000010',auth.uid(),'owner');
insert into warehouses(organization_id,name,code) values('24000000-0000-4000-8000-000000000010','Test warehouse','TEST');
set local role authenticated;
do $$
declare org uuid:='24000000-0000-4000-8000-000000000010'; s uuid; m uuid;
 payload jsonb; po uuid; inv uuid; receipt uuid; blocked boolean:=false; pay uuid;
begin
 s:=supplier_action(org,'supplier',jsonb_build_object('name','Test vendor','request_id',gen_random_uuid()));
 m:=catalog_action(org,'create','{"name":"Sample","sku":"TEST","on_hand":0}');
 payload:=jsonb_build_object('supplier_id',s,'request_id',gen_random_uuid(),
   'lines',jsonb_build_array(jsonb_build_object('mother_id',m,'unit_price_cents',123,'quantity',20,'shipping_type','pakket')));
 po:=supplier_action(org,'order',payload);
 assert supplier_action(org,'order',payload)=po;
 assert (select on_hand=0 and purchase_price_cents is null from mother_products where id=m);
 payload:=payload||jsonb_build_object('reference','SAMPLE-01','total_cents',2460,'purchase_id',po,'file_name','doc.csv',
   'attachment','data:text/csv;base64,QQo=');
 inv:=supplier_action(org,'invoice',payload);
 assert supplier_action(org,'invoice',payload)=inv;
 assert (select count(*)=1 from supplier_attachments where invoice_id=inv);
 assert (select on_hand=0 and supplier_id=s and purchase_price_cents=123 from mother_products where id=m);
 assert (select total_cents=2460 and lines->0->>'name'='Sample' from supplier_invoices where id=inv);
 begin
   perform supplier_action(org,'invoice',payload||jsonb_build_object('request_id',gen_random_uuid()));
 exception when others then blocked:=true; end;
 assert blocked;
 payload:=jsonb_build_object('request_id',gen_random_uuid(),'supplier_id',s,'invoice_id',inv,'confirm',true);
 receipt:=supplier_action(org,'receive',payload);
 assert supplier_action(org,'receive',payload||jsonb_build_object('request_id',gen_random_uuid()))=receipt;
 assert (select count(*)=1 from mother_stock_ledger where mother_id=m and delta_on_hand=20);
 assert (select on_hand=20 from mother_products where id=m);
 assert (select status='received' and emailed_at is null from purchase_orders where id=po);
 payload:=payload||jsonb_build_object('amount_cents',1400);
 pay:=supplier_action(org,'payment',payload);
 assert supplier_action(org,'payment',payload)=pay;
 blocked:=false;
 begin
   perform supplier_action(org,'payment',payload||jsonb_build_object('request_id',gen_random_uuid()));
 exception when others then blocked:=true; end;
 assert blocked;
 assert (select total_cents-paid_cents=1060 from supplier_invoices where id=inv);
 assert (select count(*)=1 from supplier_payments where invoice_id=inv);
end $$;
rollback;
