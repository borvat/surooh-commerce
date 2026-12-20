-- Scans are saved once on the selected list, separate from stock movements.
begin;
set local request.jwt.claims to '{"role":"authenticated","sub":"31000000-0000-4000-8000-000000000001"}';
insert into organizations(id,name,slug) values
 ('31000000-0000-4000-8000-000000000010','Picking test','picking-test'),
 ('31000000-0000-4000-8000-000000000011','Separate company','picking-separate');
insert into organization_members(organization_id,user_id,role) values
 ('31000000-0000-4000-8000-000000000010',auth.uid(),'warehouse'),
 ('31000000-0000-4000-8000-000000000010','31000000-0000-4000-8000-000000000002','warehouse'),
 ('31000000-0000-4000-8000-000000000010','31000000-0000-4000-8000-000000000003','ops');
insert into warehouses(id,organization_id,code,name) values
 ('31000000-0000-4000-8000-000000000020','31000000-0000-4000-8000-000000000010','T','Test');
insert into components(id,organization_id,sku,barcode,name) values
 ('31000000-0000-4000-8000-000000000030','31000000-0000-4000-8000-000000000010','TEST-SKU','12345678','Test part');
insert into pick_lists(id,organization_id,warehouse_id,assigned_to) values
 ('31000000-0000-4000-8000-000000000040','31000000-0000-4000-8000-000000000010','31000000-0000-4000-8000-000000000020',auth.uid());
insert into pick_list_lines(id,organization_id,pick_list_id,component_id,quantity_required) values
 ('31000000-0000-4000-8000-000000000050','31000000-0000-4000-8000-000000000010','31000000-0000-4000-8000-000000000040','31000000-0000-4000-8000-000000000030',2);
set local role authenticated;
do $$
declare
 org uuid:='31000000-0000-4000-8000-000000000010';
 item uuid:='31000000-0000-4000-8000-000000000050';
 request uuid:=gen_random_uuid(); blocked boolean; worker text:=current_setting('request.jwt.claims');
begin
 assert not has_table_privilege('authenticated','public.pick_list_lines','update');
 perform scan_pick_item(org,item,'pick','TEST-SKU',0,request);
 perform scan_pick_item(org,item,'pick','TEST-SKU',0,request);
 assert (select quantity_picked=1 and quantity_packed=0 from pick_list_lines where id=item);
 assert (select status='picking' from pick_lists where organization_id=org);
 blocked:=false;
 begin perform scan_pick_item(org,item,'pick','TEST-SKU',0,gen_random_uuid()); exception when others then blocked:=true; end;
 assert blocked,'stale scan';
 blocked:=false;
 begin perform scan_pick_item(org,item,'pick','invalid',1,gen_random_uuid()); exception when others then blocked:=true; end;
 assert blocked,'unknown barcode';
 blocked:=false;
 begin perform scan_pick_item('31000000-0000-4000-8000-000000000011',item,'pick','TEST-SKU',1,gen_random_uuid()); exception when others then blocked:=true; end;
 assert blocked,'different company';
 perform set_config('request.jwt.claims','{"sub":"31000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
 blocked:=false;
 begin perform scan_pick_item(org,item,'pick','TEST-SKU',1,gen_random_uuid()); exception when others then blocked:=true; end;
 assert blocked,'different assignee';
 perform set_config('request.jwt.claims','{"sub":"31000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
 blocked:=false;
 begin perform scan_pick_item(org,item,'pick','TEST-SKU',1,gen_random_uuid()); exception when others then blocked:=true; end;
 assert blocked,'no warehouse grant';
 perform set_config('request.jwt.claims',worker,true);
 perform scan_pick_item(org,item,'pack','12345678',0,gen_random_uuid());
 blocked:=false;
 begin perform scan_pick_item(org,item,'pack','12345678',1,gen_random_uuid()); exception when others then blocked:=true; end;
 assert blocked,'pack before pick';
 perform scan_pick_item(org,item,'pick','12345678',1,gen_random_uuid());
 perform scan_pick_item(org,item,'pack','12345678',1,request);
 perform scan_pick_item(org,item,'pack','12345678',1,request);
 assert (select status='packed' from pick_lists where organization_id=org);
 assert (select quantity_packed=2 and quantity_picked=2 and scan_verified_at is not null from pick_list_lines where id=item);
end $$;
reset role;
do $$ begin
 assert (select count(*)=4 from public.audit_log where entity='pick_list_line' and organization_id='31000000-0000-4000-8000-000000000010');
 assert not exists(select from public.mother_stock_ledger where organization_id='31000000-0000-4000-8000-000000000010');
end $$;
rollback;
