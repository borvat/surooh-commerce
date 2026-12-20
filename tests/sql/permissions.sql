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
 uid uuid:='26000000-0000-4000-8000-000000000003'; channel uuid; aid uuid:='26000000-0000-4000-8000-000000000002'; r uuid; blocked boolean; new_org uuid;
begin
 perform set_config('request.jwt.claims',supervisor,true);
 assert (select count(*)=1 from sales_channels);
 select id into strict channel from sales_channels;
 assert may_manage_store(channel);
 perform set_config('request.jwt.claims',director,true);
 perform save_store_setup(channel,'supervisor','{}');
 assert exists(select from company_directory where organization_id=a and user_id=aid and assignment_pending);
 assert not exists(select from chat_contacts where organization_id=a and user_id=aid);
 perform set_config('request.jwt.claims',supervisor,true);
 assert not is_org_member(a);
 assert not may_manage_store(channel);
 assert not exists(select from sales_channels);
 blocked:=false;
 begin perform save_store_setup(channel,'profile','{}'); exception when others then blocked:=true; end;
 assert blocked;
 blocked:=false;
 begin perform set_channel_auto_sync(channel,true,1); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',director,true);
 perform save_store_setup(channel,'supervisor',jsonb_build_object('user_id',aid));
 assert exists(select from company_directory where organization_id=a and user_id=aid and not assignment_pending);
 assert exists(select from chat_contacts where organization_id=a and user_id=aid);
 perform set_config('request.jwt.claims',supervisor,true);
 assert may_manage_store(channel);
 assert not section_allowed(a,'المستخدمون');
 assert not is_org_member(b);
 blocked:=false;
 begin perform choose_company(b); exception when others then blocked:=true; end;
 assert blocked;
 blocked:=false;
 begin perform catalog_action(b,'create','{"name":"Sample","sku":"TEST"}'); exception when others then blocked:=true; end;
 assert blocked;
 blocked:=false;
 begin perform set_member_role(a,'assistant@example.test','accounting'); exception when others then blocked:=true; end;
 assert blocked;
 perform institution_action(a,'New Company');
 select id into strict r from institution_requests where organization_id=a;
 blocked:=false;
 begin perform institution_action(a,null,r,true); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',seller,true);
 assert (select count(*)=0 from bol_readonly_records where kind='invoice');
 assert (select count(*)=0 from sales_channels);
 assert (select count(*)=1 from channel_summary);
 assert (select count(*)=0 from organizations);
 assert not section_allowed(a,'المالية');
 perform set_config('request.jwt.claims',director,true);
 assert (select count(*)=2 from bol_readonly_records where kind='invoice');
 assert (select count(*)=4 from company_directory);
 perform change_member(a,aid,'المستخدمون',true);
 perform institution_action(a,null,r,true);
 select target_org into strict new_org from institution_requests where id=r;
 assert (select count(*)=1 from sales_channels where organization_id=new_org and not active and not auto_sync_enabled and supervisor_id=aid);
 perform set_config('request.jwt.claims',supervisor,true);
 assert is_org_member(new_org) and not is_org_member(b);
 assert section_allowed(a,'المستخدمون');
 assert not section_allowed(new_org,'المستخدمون');
 blocked:=false;
 begin perform set_member_role(a,'assistant@example.test','admin'); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',director,true);
 perform change_member(a,aid,'المالية',false);
 perform set_config('request.jwt.claims',supervisor,true);
 assert not section_allowed(a,'المالية');
 blocked:=false;
 begin perform change_member(a,uid,'المالية',true); exception when others then blocked:=true; end;
 assert blocked;
 blocked:=false;
 begin perform set_member_role(a,'assistant@example.test','accounting'); exception when others then blocked:=true; end;
 assert blocked;
 perform set_config('request.jwt.claims',director,true);
 perform change_member(a,aid,'المالية',true);
 perform set_config('request.jwt.claims',supervisor,true);
 perform change_member(a,uid,'المالية',true);
 perform set_config('request.jwt.claims',seller,true);
 assert (select count(*)=1 from bol_readonly_records where kind='invoice');
 perform set_config('request.jwt.claims',director,true);
 perform change_member(a,uid,'active',false);
 perform set_config('request.jwt.claims',seller,true);
 assert not is_org_member(a) and not has_org_role(a,array['ops']::app_role[]);
 assert current_org_id() is null;
 assert (select count(*)=0 from company_directory);
 assert (select count(*)=0 from channel_summary);
 assert (select count(*)=0 from bol_readonly_records);
 blocked:=false;
 begin perform create_manual_order(a,'{}'); exception when others then blocked:=true; end;
 assert blocked;
end $$;
rollback;
