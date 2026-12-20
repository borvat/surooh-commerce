begin;
set local request.jwt.claims to '{"role":"authenticated","sub":"25000000-0000-4000-8000-000000000001"}';
insert into organizations(id,name,slug) values ('25000000-0000-4000-8000-000000000010','Test business','test-warehouse');
insert into organization_members(organization_id,user_id,role) values('25000000-0000-4000-8000-000000000010',auth.uid(),'owner');
set local role authenticated;
do $$
declare org uuid:='25000000-0000-4000-8000-000000000010'; wh uuid; bin uuid; item uuid; count_id uuid; version timestamptz;
 act jsonb; blocked boolean:=false; order_id uuid;
begin
 wh:=inventory_action(org,'warehouse',jsonb_build_object('name','Test','code','W','request_id',gen_random_uuid()));
 bin:=inventory_action(org,'location',jsonb_build_object('warehouse_id',wh,'code','A-01-03','request_id',gen_random_uuid()));
 item:=catalog_action(org,'create','{"name":"Sample","sku":"TEST","on_hand":20,"ean":"12345678"}');
 select updated_at into version from mother_products where id=item;
 act:=jsonb_build_object('mother_id',item,'location_id',bin,'confirm',true,'system_qty',20,'request_id',gen_random_uuid(),'version',version);
 perform inventory_action(org,'move',act);
 assert (select warehouse_location='A-01-03' from mother_products where id=item);
 select updated_at into version from mother_products where id=item;
 act:=act||jsonb_build_object('version',version,'barcode','12345678','counted_qty',19,'request_id',gen_random_uuid());
 count_id:=inventory_action(org,'count',act);
 assert inventory_action(org,'count',act)=count_id;
 assert (select state='pending' and variance=-1 from warehouse_counts where id=count_id);
 assert (select on_hand=20 from mother_products where id=item);
 act:=jsonb_build_object('count_id',count_id,'reason','Counted twice','request_id',gen_random_uuid());
 perform inventory_action(org,'approve',act);
 perform inventory_action(org,'approve',act);
 assert (select count(*)=1 from mother_stock_ledger where mother_id=item and delta_on_hand=-1);
 select updated_at into version from mother_products where id=item;
 count_id:=inventory_action(org,'count',jsonb_build_object('version',version,'mother_id',item,'barcode','TEST',
    'system_qty',19,'counted_qty',16,'request_id',gen_random_uuid()));
 order_id:=create_manual_order(org,jsonb_build_object('ref','C-1','lines',jsonb_build_array(jsonb_build_object('mother_id',item,'qty',1,'amount',400))));
 assert (select warehouse_location='A-01-03' from order_workflow_lines where workflow_id=order_id);
 act:=act||jsonb_build_object('count_id',count_id,'request_id',gen_random_uuid());
 begin
   perform inventory_action(org,'approve',act);
 exception when others then blocked:=true; end;
 assert blocked;
 assert (select on_hand=19 and reserved=1 from mother_products where id=item);
 perform inventory_action(org,'reject',act);
 assert (select state='rejected' from warehouse_counts where id=count_id);
end $$;
rollback;
