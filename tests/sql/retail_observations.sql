begin;
set local request.jwt.claims to '{"role":"authenticated","sub":"29000000-0000-4000-8000-000000000001"}';
do $$
declare org uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); base uuid; child uuid; rid uuid; blocked boolean;
begin
 insert into organizations(id,name,slug) values(org,'Retail source','source-'||org);
 insert into organization_members(organization_id,user_id,role) values(org,auth.uid(),'owner');
 insert into sales_channels(id,organization_id,code,name,provider,status,is_demo,auto_sync_enabled,sync_interval_minutes,next_sync_at)
  values(ch,org,'OBS','Example','bol','connected',false,true,1,now());
 base:=catalog_action(org,'create','{"name":"Sample","sku":"OBS","on_hand":500,"ean":"12345678"}');
 select id into child from mother_child_offers where mother_id=base;
 update mother_child_offers set channel_id=ch,fulfillment='FBB',bol_offer_id='OF1' where id=child;
 assert not has_function_privilege('authenticated','public.apply_retail_observations(uuid,uuid,text,jsonb)','execute');
 assert not has_function_privilege('anon','public.catalog_refresh_batch(uuid)','execute');
 rid:=claim_channel_sync(ch,'cron');
 assert rid is not null;
 assert claim_channel_sync(ch,'manual') is null;
 assert claim_channel_sync(ch,'auto') is null;
 perform apply_retail_observations(ch,rid,'inventory','[{"ean":"12345678","units":7}]');
 perform apply_retail_observations(ch,rid,'commissions','[{"offer":"OF1","ean":"12345678","price":1500,"cents":200}]');
 perform apply_retail_observations(ch,rid,'invoice_requests','[{"shipment":"SHIP1","ref":"ORDER1","state":"INVOICE_REQUESTED"}]');
 assert (select lvb_stock=7 and quoted_commission_cents=200 from mother_child_offers where id=child);
 assert (select count(*)=1 from retail_invoice_requests where channel_id=ch and order_reference='ORDER1');
 assert (select on_hand=500 and reserved=0 from mother_products where id=base);
 blocked:=false;
 begin perform apply_retail_observations(ch,rid,'inventory','[{"ean":"12345678","units":-2}]'); exception when others then blocked:=true; end;
 assert blocked;
 assert (select lvb_stock=7 from mother_child_offers where id=child);
 perform finish_channel_sync(ch,rid,'{"state":"partial","message":"invoices: timed out","orders":4,"offers":1,"successful":["orders","offers","inventory"]}');
 assert (select last_order_sync_at is not null and last_auto_sync_at is null and sync_status='partial'
    and sync_sources?'inventory' and not sync_sources?'invoices' from sales_channels where id=ch);
 assert (select c.next_sync_at=date_trunc('minute',s.started_at)+interval '1 minute'
   from sales_channels c join channel_sync_runs s on c.id=s.channel_id where s.id=rid);
 -- Simulate one second before and one second after the next cron slot.
 update sales_channels set next_sync_at=clock_timestamp()+interval '1 second' where id=ch;
 assert claim_channel_sync(ch,'cron') is null;
 update sales_channels set next_sync_at=clock_timestamp()-interval '1 second' where id=ch;
 assert claim_channel_sync(ch,'cron') is not null;
 assert claim_channel_sync(ch,'auto') is null;
 blocked:=false;
 begin perform apply_retail_observations(ch,rid,'inventory','[]'); exception when others then blocked:=true; end;
 assert blocked;
 assert (select lvb_stock=7 from mother_child_offers where id=child);
end $$;
rollback;
