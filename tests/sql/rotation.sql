begin;
set local request.jwt.claims to '{"role":"service_role"}';
do $$
declare org uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); first_batch text[]; second_batch text[]; rows jsonb;
begin
 insert into organizations(id,name,slug) values(org,'Rotation','rotation-'||org);
 insert into sales_channels(id,organization_id,code,name,account_label,provider,status,is_demo)
  values(ch,org,'T','Test','Demo','bol','connected',false);
 assert not has_function_privilege('authenticated','public.apply_bol_enrichment(uuid,jsonb)','execute');
 assert not has_function_privilege('authenticated','public.upsert_bol_offers(uuid,jsonb,boolean)','execute');
 assert not has_function_privilege('service_role','public.record_offer_values(uuid,jsonb)','execute');
 select jsonb_agg(jsonb_build_object('offerId','OFF'||x,'ean',(5000000000000+x)::text,'title','Offer '||x,
 'reference','UNIT-'||x,'stock',5,'fulfilmentMethod','FBR','forSale',true)) into rows from generate_series(1,111) x;
 perform upsert_bol_offers(ch,rows,false);
 select array_agg(external_offer_id),jsonb_agg(jsonb_build_object('offerId',external_offer_id,'stock',2))
    into first_batch,rows from catalog_refresh_batch(ch);
 assert cardinality(first_batch)=50;
 assert apply_bol_enrichment(ch,rows)=50;
 assert (select count(*)=50 from channel_listings where channel_id=ch and catalog_checked_at is not null and enriched_at is null);
 select array_agg(external_offer_id) into second_batch from catalog_refresh_batch(ch);
 assert cardinality(second_batch)=50 and not first_batch && second_batch;
 assert apply_bol_enrichment(ch,jsonb_build_array(jsonb_build_object('offerId',second_batch[1],'imageUrl','https://example.test/a.jpg')))=1;
 assert (select enriched_at is not null from channel_listings where channel_id=ch and external_offer_id=second_batch[1]);
 assert (select count(*)=111 from mother_products where organization_id=org and on_hand=5);
 perform upsert_bol_offers(ch,'[
  {"offerId":"S1","ean":"51234567","fulfilmentMethod":"FBR","title":"One","stock":7,"reference":"SHARED"},
  {"offerId":"S2","ean":"51234567","fulfilmentMethod":"FBR","title":"Two","stock":12,"reference":"SHARED"},
  {"offerId":"S3","ean":"51234567","fulfilmentMethod":"FBB","title":"Three","stock":650,"reference":"SHARED"}
 ]',false);
 assert (select count(*)=1 from mother_products where organization_id=org and on_hand=12);
 assert (select count(distinct mother_id)=1 and count(*)=3 from mother_child_offers where channel_id=ch and ean='51234567');
 perform apply_bol_enrichment(ch,'[{"offerId":"S2","stock":90}]');
 assert (select count(*)=1 from mother_products where organization_id=org and on_hand=12);
end $$;
rollback;
