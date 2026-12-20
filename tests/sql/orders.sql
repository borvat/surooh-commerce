-- Run only against a disposable migrated local PostgreSQL database.
begin;
set local request.jwt.claims to '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000001","email":"owner@example.test"}';
insert into public.organizations(id,name,slug) values
 ('10000000-0000-4000-8000-000000000011','SQL suite','sql-suite');
insert into public.organization_members(organization_id,user_id,role)
 values('10000000-0000-4000-8000-000000000011',auth.uid(),'owner');
set local role authenticated;
do $$
declare
 org uuid:='10000000-0000-4000-8000-000000000011';
 base uuid; pack uuid; customer_order uuid; first_request jsonb; second_request jsonb;
 sale order_workflow_lines; m mother_products; component uuid; bundle uuid; blocked boolean;
begin
 base:=catalog_action(org,'create','{"name":"Cotton","sku":"C","on_hand":500,"purchase_price_cents":500,"commission_cents":0,"shipping_cents":0}');
 component:=catalog_action(org,'create','{"name":"Linen","sku":"L","on_hand":35}');
 bundle:=catalog_action(org,'create','{"name":"Box","sku":"B"}');
 assert (select count(*)=3 from mother_child_offers where ean is null and mapping_status='PENDING');
 perform catalog_action(org,'link',jsonb_build_object('id',base,'ean','12345678','pieces',6));
 select id into strict pack from mother_child_offers where mother_id=base and ean='12345678';
 first_request:=jsonb_build_object('ref','C-1','lines',jsonb_build_array(
   jsonb_build_object('mother_id',base,'child_id',pack,'qty',2,'amount',8000,'pieces',1)));
 customer_order:=create_manual_order(org,first_request);
 assert create_manual_order(org,first_request)=customer_order;
 select * into strict sale from order_workflow_lines where workflow_id=customer_order;
 assert sale.final_pieces=12 and sale.unit_cost_cents=3000;
 assert (select profit_cents=2000 from order_workflow where id=customer_order);
 select * into strict m from mother_products where id=base;
 assert m.on_hand=500 and m.reserved=12 and mother_available(m)=488;
 perform progress_orders(org,array[customer_order],'cancelled');
 perform progress_orders(org,array[customer_order],'cancelled');
 assert (select mother_available(x)=500 from mother_products x where id=base);
 assert (select count(*)=2 from mother_stock_ledger where workflow_line_id=sale.id);
 perform catalog_action(org,'bundle',jsonb_build_object('id',bundle,'component_id',base,'pieces',3));
 perform catalog_action(org,'bundle',jsonb_build_object('id',bundle,'component_id',component,'pieces',2));
 second_request:=jsonb_build_object('ref','B-1','lines',jsonb_build_array(
   jsonb_build_object('mother_id',bundle,'qty',2,'amount',5500,'pieces',3)));
 customer_order:=create_manual_order(org,second_request);
 assert (select reserved=18 from mother_products where id=base);
 assert (select reserved=12 from mother_products where id=component);
 -- A change to the recipe cannot affect a pending order.
 perform catalog_action(org,'bundle',jsonb_build_object('id',bundle,'component_id',component,'pieces',5));
 perform progress_orders(org,array[customer_order],'confirmed','{"package_type":"pakket"}');
 perform progress_orders(org,array[customer_order],'awaiting_shipment');
 perform progress_orders(org,array[customer_order],'shipped');
 perform progress_orders(org,array[customer_order],'shipped');
 assert (select on_hand=482 and reserved=0 from mother_products where id=base);
 assert (select on_hand=23 and reserved=0 from mother_products where id=component);
 perform progress_orders(org,array[customer_order],'returned','{"outcome":"restock"}');
 assert (select on_hand=500 from mother_products where id=base);
 assert (select on_hand=35 from mother_products where id=component);
 blocked:=false;
 begin
  perform create_manual_order(org,jsonb_build_object('ref','bad','lines',jsonb_build_array(
    jsonb_build_object('mother_id',base,'qty',2,'amount',30),
    jsonb_build_object('mother_id',component,'qty',36,'amount',40))));
 exception when raise_exception then blocked:=true; end;
 assert blocked and not exists(select from order_workflow where order_ref='bad');
 assert (select reserved=0 from mother_products where id=base);
end $$;
rollback;
