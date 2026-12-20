-- Synthetic seller identities only, no outbound calls.
begin;
set local request.jwt.claims to '{"role":"authenticated","sub":"23000000-0000-4000-8000-000000000001"}';
insert into organizations(id,name,slug) values
 ('23000000-0000-4000-8000-000000000010','Company A','test-invoice-a'),
 ('23000000-0000-4000-8000-000000000020','Company B','test-invoice-b');
insert into organization_members(organization_id,user_id,role) select id,auth.uid(),'owner' from organizations where slug in ('test-invoice-a','test-invoice-b');
insert into sales_channels(organization_id,code,name,status,provider,last_order_sync_at,is_demo)
 select id,'T','Test profile','connected','bol',now(),false from organizations where slug in ('test-invoice-a','test-invoice-b');
select set_channel_retailer(id,jsonb_build_object('displayName','Official','companyName',code,'kvkNumber','12345678',
 'vatNumber','NL123456789B01','emailAddress','test@example.test')) from sales_channels where organization_id in ('23000000-0000-4000-8000-000000000010','23000000-0000-4000-8000-000000000020');
set local role authenticated;
do $$
declare org uuid; c uuid; m uuid; o uuid; letter text; invalid boolean;
begin
 for org,letter in select id,right(name,1) from organizations where slug in ('test-invoice-a','test-invoice-b') loop
  select id into strict c from sales_channels where organization_id=org;
  invalid:=false;
  begin
   perform save_store_setup(c,'review','{}');
  exception when others then invalid:=true; end;
  assert invalid;
  perform save_store_setup(c,'profile','{"store_name":"Untrusted","contact_email":"spoof@example.test",
    "kvk_number":"87654321","address_line1":"A1","postal_code":"3000 AA","city":"Town","country":"NL","returns_address":"A2",
    "logo_data":"data:image/png;base64,AAAA","iban":"NL00TEST1234567890","contact_phone":"+31000000000","bank_name":"Test"}');
  assert (select store_name='Official' and contact_email='test@example.test' and kvk_number='12345678' from sales_channels where id=c);
  perform save_store_setup(c,'review','{}');
  perform save_store_setup(c,'activate','{}');
  perform save_store_setup(c,'invoicing',jsonb_build_object('prefix',letter,'next_number',41,'template','classic','accent','#002266'));
  m:=catalog_action(org,'create','{"name":"Sample","sku":"TEST","on_hand":8}');
  o:=create_manual_order(org,jsonb_build_object('ref','same-ref','lines',jsonb_build_array(jsonb_build_object('mother_id',m,'qty',1,'amount',400))));
  set constraints manual_document immediate;
  assert (select count(*)=1 from seller_documents where organization_id=org and kind='invoice' and document_no=letter||'-000041' and not draft and items->0->>'name'='Sample');
  perform progress_orders(org,array[o],'cancelled');
  perform progress_orders(org,array[o],'cancelled');
  assert (select count(*)=1 from seller_documents where organization_id=org and kind='credit' and document_no=letter||'-000042' and amount_cents=400);
  perform set_channel_auto_sync(c,true,1);
  assert (select auto_sync_enabled and sync_interval_minutes=1 from sales_channels where id=c);
  perform save_store_setup(c,'pause','{}');
  assert (select not auto_sync_enabled and not active and status='paused' from sales_channels where id=c);
  assert (select next_number=43 from company_invoicing where organization_id=org);
  set constraints manual_document deferred;
 end loop;
 assert (select count(*)=4 from seller_documents where organization_id in ('23000000-0000-4000-8000-000000000010','23000000-0000-4000-8000-000000000020'));
end $$;
rollback;
