begin;
insert into organizations(id,name,slug) values
 ('26000000-0000-4000-8000-000000000010','Team A','access-team-a'),
 ('26000000-0000-4000-8000-000000000020','Team B','access-team-b');
insert into profiles(id,email) values
 ('26000000-0000-4000-8000-000000000001','director@example.test'),
 ('26000000-0000-4000-8000-000000000002','team-a@example.test'),
 ('26000000-0000-4000-8000-000000000003','assistant@example.test');
insert into organization_members(organization_id,user_id,role) values
 ('26000000-0000-4000-8000-000000000010','26000000-0000-4000-8000-000000000001','owner'),
 ('26000000-0000-4000-8000-000000000020','26000000-0000-4000-8000-000000000001','owner'),
 ('26000000-0000-4000-8000-000000000010','26000000-0000-4000-8000-000000000002','admin'),
 ('26000000-0000-4000-8000-000000000010','26000000-0000-4000-8000-000000000003','ops');
insert into sales_channels(organization_id,code,name,status,provider,is_demo)
 select id,'QA','Test profile','connected','bol',false from organizations where slug in ('access-team-a','access-team-b');
insert into bol_readonly_records(organization_id,channel_id,kind,external_id,raw)
 select organization_id,id,'invoice','TEST-01','{}' from sales_channels where code='QA' and name='Test profile';
set local role authenticated;
do $$
declare a uuid:='26000000-0000-4000-8000-000000000010'; b uuid:='26000000-0000-4000-8000-000000000020';
 director text:='{"sub":"26000000-0000-4000-8000-000000000001","role":"authenticated"}';
 supervisor text:='{"sub":"26000000-0000-4000-8000-000000000002","role":"authenticated"}';
 seller text:='{"sub":"26000000-0000-4000-8000-000000000003","role":"authenticated"}';
 uid uuid:='26000000-0000-4000-8000-000000000003'; aid uuid:='26000000-0000-4000-8000-000000000002'; r uuid; blocked boolean; new_org uuid;
begin
 perform set_config('request.jwt.claims',director,true);
 blocked:=false;
 begin perform save_preferences(a,'{"language":"nl","currency":"GBP","notifications":false,"backups":true}'); exception when others then blocked:=true; end;
 assert blocked;
 perform save_preferences(a,'{"language":"nl","currency":"GBP","rate":0.86,"date":"2025-01-01","notifications":false,"backups":true}');
 assert (select currency='GBP' and reporting_rate=0.86 from display_preferences where organization_id=a);
 blocked:=false;
 begin perform save_preferences(a,'{"language":"en","currency":"EUR","notifications":true,"backups":true}'); exception when others then blocked:=true; end;
 assert blocked,'stale form';
 new_org:=catalog_action(a,'create','{"name":"Book","sku":"BK","on_hand":50}');
 perform catalog_action(b,'create','{"name":"Bookshop","sku":"BK2","on_hand":1}');
 assert jsonb_array_length(inventory_snapshot(a)->'mothers')=1;
 assert (inventory_snapshot(a)->'mothers'->0->>'id')::uuid=new_org;
 perform create_manual_order(a,jsonb_build_object('ref','DOC-1','lines',jsonb_build_array(
  jsonb_build_object('mother_id',new_org,'qty',1,'amount',400,'pieces',1))));
 set constraints all immediate;
 assert (select document_language='nl' and amount_cents=400 from seller_documents where order_reference='DOC-1');
 perform save_preferences(a,jsonb_build_object('language','ar','currency','EUR','notifications',true,'backups',false,'revision',(select updated_at from platform_settings where organization_id=a)));
 blocked:=false;
 begin perform inventory_snapshot(a); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',seller,true);
 assert (select count(*)=1 from display_preferences where organization_id=a);
 assert not exists(select from platform_settings where organization_id=a);
 blocked:=false;
 begin perform save_preferences(a,'{}'); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',supervisor,true);
 blocked:=false;
 begin perform inventory_snapshot(b); exception when others then blocked:=true; end;
 assert blocked;
end $$;
rollback;
