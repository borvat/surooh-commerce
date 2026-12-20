-- A priced header does not prove individual amounts. A later detail must
-- settle both the invoice and any intervening inspections exactly once.
begin;
set local request.jwt.claims to '{"role":"authenticated","sub":"29000000-0000-4000-8000-000000000001"}';
do $$
declare org uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); base uuid; ret uuid;
 sale uuid; payload jsonb; invoice uuid; zero_price jsonb;
begin
 insert into organizations(id,name,slug) values(org,'Deferred prices','deferred-'||org);
 insert into organization_members(organization_id,user_id,role) values(org,auth.uid(),'owner');
 insert into sales_channels(id,organization_id,code,name,provider,status,is_demo)
  values(ch,org,'T','Test','bol','connected',false);
 base:=catalog_action(org,'create','{"name":"Sample","sku":"P","on_hand":500,"ean":"12345678"}');
 update mother_child_offers set channel_id=ch,pieces_from_mother=6,bol_offer_id='OF1' where mother_id=base;
 payload:='{"orderItems":[{"orderItemId":"001","product":{"ean":"12345678"},"quantity":3,"quantityShipped":3,"fulfilment":{"method":"FBR"}}]}';
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,amount_cents,raw)
  values(org,ch,'late','order',now(),'SHIPPED',3699,payload) returning id into sale;
 assert (select on_hand=482 from mother_products where id=base);
 assert not exists(select from seller_documents where organization_id=org),'Missing prices must not issue an invoice';
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,raw)
  values(org,ch,'ret1','return',now(),'open','{"returnItems":[{"rmaId":"a","orderId":"late","ean":"12345678","quantity":1},{"rmaId":"b","orderId":"late","orderItemId":"001","quantity":2}]}') returning id into ret;
 perform inspect_retail_return(ret,'a','restock');
 assert (select on_hand=488 from mother_products where id=base);
 assert not exists(select from seller_documents where organization_id=org);
 update bol_readonly_records set raw=jsonb_set(payload,'{orderItems,0,unitPrice}','100') where id=sale;
 assert not exists(select from seller_documents where organization_id=org),'Header mismatch';
 payload:=jsonb_set(payload,'{orderItems,0,unitPrice}','12.33');
 update bol_readonly_records set raw=payload where id=sale;
 update bol_readonly_records set raw=payload where id=sale;
 select id into strict invoice from seller_documents where organization_id=org and kind='invoice'
  and amount_cents=3699 and items#>>'{0,amount}'='3699';
 assert (select count(*)=1 and sum(amount_cents)=1233 from seller_documents where original_id=invoice);
 assert (select amount_cents=3699 from order_workflow_lines where mother_id=base);
 perform inspect_retail_return(ret,'b','dispose');
 perform inspect_retail_return(ret,'b','dispose');
 assert (select count(*)=2 and sum(amount_cents)=3699 from seller_documents where original_id=invoice);
 assert (select on_hand=488 and reserved=0 from mother_products where id=base);
 -- An actual zero on the item still counts as a verified amount.
 zero_price:=jsonb_set(payload,'{orderItems,0,unitPrice}','0');
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,amount_cents,raw)
  values(org,ch,'free','order',now(),'SHIPPED',0,zero_price);
 assert exists(select from seller_documents where organization_id=org and order_reference='free' and amount_cents=0);
 -- Partial and full cancellation credit only the remaining outstanding amount.
 payload:='{"orderItems":[{"orderItemId":"F","quantity":3,"unitPrice":12.33,"fulfilment":{"method":"FBB"}}]}';
 insert into bol_readonly_records(organization_id,channel_id,external_id,kind,occurred_at,status,amount_cents,raw)
  values(org,ch,'external','order',now(),'OPEN',3699,payload) returning id into sale;
 select id into strict invoice from seller_documents where organization_id=org and kind='invoice' and order_reference='external';
 update bol_readonly_records set raw=jsonb_set(payload,'{orderItems,0,quantityCancelled}','1'),amount_cents=2466 where id=sale;
 assert exists(select from seller_documents where original_id=invoice and amount_cents=1233);
 update bol_readonly_records set status='CANCELLED',amount_cents=0 where id=sale;
 update bol_readonly_records set status='CANCELLED',amount_cents=0 where id=sale;
 assert exists(select from seller_documents where original_id=invoice and amount_cents=2466 and items#>>'{0,amount}'='2466');
 assert (select count(*)=2 and sum(amount_cents)=3699 from seller_documents where original_id=invoice);
end $$;
rollback;
