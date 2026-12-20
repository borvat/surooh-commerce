-- Run only against disposable PostgreSQL. Replaying a listing or an
-- order must never duplicate reservations or consume marketplace stock.
begin;
set local request.jwt.claims to '{"role":"authenticated","sub":"21000000-0000-4000-8000-000000000001"}';
do $$
declare org uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); base uuid; child uuid;
 ret uuid; rec uuid; payload jsonb; fbb jsonb; info text;
begin
 insert into organizations(id,name,slug) values(org,'Retail test','retailer-'||org);
 insert into organization_members(organization_id,user_id,role) values(org,auth.uid(),'owner');
 insert into sales_channels(id,organization_id,code,name,provider,status,is_demo)
  values(ch,org,'T','Test','bol','connected',false);
 base:=catalog_action(org,'create','{"name":"Sample","sku":"P","on_hand":500,"ean":"12345678"}');
 select id into child from mother_child_offers where mother_id=base;
 update mother_child_offers set channel_id=ch,pieces_from_mother=6,bol_offer_id='OF1' where id=child;
 payload:='{"orderItems":[{"orderItemId":"001","product":{"ean":"12345678"},"quantity":2,"unitPrice":12.33,"fulfilment":{"method":"FBR"}}]}';
 fbb:=jsonb_set(payload,'{orderItems,0,fulfilment,method}','"FBB"');
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'external','order',now(),'OPEN',fbb),(org,ch,'history','order',now()-interval '2 days','OPEN',payload);
 assert (select inventory_status='external' from bol_readonly_records where channel_id=ch and external_id='external');
 assert (select inventory_status='archived' from bol_readonly_records where channel_id=ch and external_id='history');
 assert (select mother_available(m)=500 from mother_products m where m.id=base);
 -- A backfilled order predating the product's opening balance needs review.
 update sales_channels set inventory_from=now()-interval '10 minutes' where id=ch;
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'earlier','order',now()-interval '10 seconds','OPEN',payload);
 assert (select inventory_status='review' and inventory_note is not null from bol_readonly_records where channel_id=ch and external_id='earlier');
 assert (select mother_available(m)=500 from mother_products m where m.id=base);
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'match','order',now(),'OPEN',payload) returning id into rec;
 select inventory_note into info from bol_readonly_records where id=rec;
 assert (select inventory_status='applied' from bol_readonly_records where id=rec),coalesce(info,'missing projection');
 assert (select mother_available(m)=488 from mother_products m where m.id=base);
 update bol_readonly_records set raw=payload where id=rec;
 assert (select count(*)=1 from mother_stock_ledger where mother_id=base and event='reserve');
 update mother_child_offers set pieces_from_mother=3 where id=child;
 update bol_readonly_records set raw=jsonb_set(payload,'{orderItems,0,quantityCancelled}','1') where id=rec;
 assert (select mother_available(m)=494 from mother_products m where m.id=base);
 update bol_readonly_records set status='CANCELLED' where id=rec;
 update bol_readonly_records set status='CANCELLED' where id=rec;
 assert (select mother_available(m)=500 from mother_products m where m.id=base);
 assert (select count(*)=2 from mother_stock_ledger where mother_id=base and event='release');
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'ship','order',now(),'OPEN',payload) returning id into rec;
 update bol_readonly_records set status='SHIPPED',raw=jsonb_set(payload,'{orderItems,0,quantityShipped}','2') where id=rec;
 assert (select on_hand=494 and reserved=0 from mother_products where id=base);
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'ret1','return',now(),'open','{"returnItems":[{"rmaId":"a","orderId":"ship","ean":"12345678","quantity":1},{"rmaId":"b","orderId":"ship","orderItemId":"001","quantity":1}]}') returning id into ret;
 assert (select on_hand=494 from mother_products where id=base);
 perform inspect_retail_return(ret,'a','restock');
 perform inspect_retail_return(ret,'a','restock');
 perform inspect_retail_return(ret,'b','dispose');
 assert (select count(*)=2 from return_inspections where record_id=ret);
 assert (select on_hand=497 from mother_products where id=base);
 update bol_readonly_records set status='OPEN',raw=payload where id=rec;
 assert (select inventory_status='review' from bol_readonly_records where id=rec);
 assert (select on_hand=497 and reserved=0 from mother_products where id=base);
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'incomplete','order',now(),'OPEN',jsonb_set(payload,'{orderItems,1}',
    '{"orderItemId":"002","quantity":1,"fulfilment":{"method":"FBR"}}')) returning id into rec;
 assert (select inventory_status='review' from bol_readonly_records where id=rec);
 assert (select on_hand=497 and reserved=0 from mother_products where id=base);
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'bulk-return','order',now(),'SHIPPED',jsonb_set(payload,'{orderItems,0,quantityShipped}','2')) returning id into rec;
 assert (select on_hand=491 from mother_products where id=base);
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'ret2','return',now(),'open','{"fulfilmentMethod":"FBR","returnItems":[{"rmaId":"missing","orderId":"bulk-return","ean":"12345678"},{"rmaId":"b","orderId":"bulk-return","ean":"12345678","expectedQuantity":2}]}') returning id into ret;
 begin
  perform inspect_retail_return(ret,'missing','restock');
  assert false,'no known quantity';
 exception when raise_exception then null; end;
 perform inspect_retail_return(ret,'b','restock');
 perform inspect_retail_return(ret,'b','restock');
 assert (select quantity=2 from return_inspections where record_id=ret);
 assert (select on_hand=497 and reserved=0 from mother_products where id=base);
end $$;
rollback;
