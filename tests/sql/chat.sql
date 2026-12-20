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
update sales_channels set supervisor_id='26000000-0000-4000-8000-000000000002'
 where organization_id='26000000-0000-4000-8000-000000000010' and code='QA';
set local role authenticated;
do $$
declare a uuid:='26000000-0000-4000-8000-000000000010'; b uuid:='26000000-0000-4000-8000-000000000020';
 director text:='{"sub":"26000000-0000-4000-8000-000000000001","role":"authenticated"}';
 supervisor text:='{"sub":"26000000-0000-4000-8000-000000000002","role":"authenticated"}';
 seller text:='{"sub":"26000000-0000-4000-8000-000000000003","role":"authenticated"}';
 uid uuid:='26000000-0000-4000-8000-000000000003'; aid uuid:='26000000-0000-4000-8000-000000000002'; r uuid; blocked boolean; new_org uuid;
begin
 perform set_config('request.jwt.claims',director,true);
 r:=chat_action(a,'direct',jsonb_build_object('user_id',uid,'request_id',aid,'body','Hello'));
 assert chat_action(a,'direct',jsonb_build_object('user_id',uid,'request_id',aid,'body','Hello'))=r;
 assert (select count(*)=1 from chat_messages where thread_id=r);
 perform chat_action(a,'broadcast',jsonb_build_object('body','News','pin',true,'request_id',gen_random_uuid()));
 assert (select count(*)=1 from chat_inbox where pinned_id is not null);
 blocked:=false;
 begin perform chat_action(b,'direct',jsonb_build_object('user_id',uid,'request_id',aid,'body','Hello')); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',supervisor,true);
 assert not exists(select from chat_inbox where id=r);
 assert not exists(select from chat_messages where thread_id=r);
 assert not exists(select from chat_contacts where organization_id=b);
 blocked:=false;
 begin perform chat_action(a,'post',jsonb_build_object('thread_id',r,'request_id',aid,'body','Not a member')); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',seller,true);
 assert (select sum(unread)=2 from chat_inbox);
 perform chat_action(a,'read',jsonb_build_object('thread_id',r,'message_id',(select id from chat_messages where thread_id=r)));
 assert (select sum(unread)=1 from chat_inbox);
 perform chat_action(a,'post',jsonb_build_object('thread_id',r,'request_id',aid,'body','Yes','sender_id',aid));
 assert (select sender_id=uid from chat_messages where body='Yes');
 blocked:=false;
 begin perform chat_action(a,'broadcast',jsonb_build_object('body','Breaking','request_id',gen_random_uuid())); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',director,true);
 assert (select unread=1 from chat_inbox where id=r);
 new_org:=catalog_action(a,'create','{"name":"Book","sku":"BK","on_hand":50}');
 perform create_manual_order(a,jsonb_build_object('ref','CHAT-1','lines',jsonb_build_array(
  jsonb_build_object('mother_id',new_org,'qty',1,'amount',400,'pieces',1))));
 assert (select count(*)=1 from chat_messages where order_reference='CHAT-1' and sender_id is null);
 perform change_member(a,uid,'الطلبات',false);
 perform set_config('request.jwt.claims',seller,true);
 assert not exists(select from chat_messages where order_reference='CHAT-1');
 perform set_config('request.jwt.claims',director,true);
 perform change_member(a,uid,'الدردشة',false);
 perform set_config('request.jwt.claims',seller,true);
 assert not exists(select from chat_inbox);
 assert not exists(select from chat_contacts);
 assert not exists(select from chat_messages);
end $$;
rollback;
