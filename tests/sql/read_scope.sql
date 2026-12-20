-- Reuse the same prepared query across changes of user and grants.
begin;
insert into organizations(id,name,slug) values
 ('28000000-0000-4000-8000-000000000010','Scale A','scale-a'),
 ('28000000-0000-4000-8000-000000000020','Scale B','scale-b');
insert into organization_members(organization_id,user_id,role)
 select id,'28000000-0000-4000-8000-000000000001','owner'
 from organizations where slug in ('scale-a','scale-b');
insert into organization_members(organization_id,user_id,role) values
 ('28000000-0000-4000-8000-000000000010','28000000-0000-4000-8000-000000000002','ops');
insert into mother_products(organization_id,name,sku,on_hand)
 select id,'Sample '||n,'SCALE-'||n,5 from organizations,generate_series(1,1050) n
 where slug in ('scale-a','scale-b');

set local role authenticated;
do $$
declare
 a uuid:='28000000-0000-4000-8000-000000000010';
 staff uuid:='28000000-0000-4000-8000-000000000002';
 owner_claim text:='{"role":"authenticated","sub":"28000000-0000-4000-8000-000000000001"}';
 staff_claim text:='{"role":"authenticated","sub":"28000000-0000-4000-8000-000000000002"}';
 n int;
begin
 for i in 1..4 loop
   perform set_config('request.jwt.claims',owner_claim,true);
   if i=3 then perform change_member(a,staff,'المنتجات',false);
   elsif i=4 then perform change_member(a,staff,'المنتجات',true); end if;
   if i<>1 then perform set_config('request.jwt.claims',staff_claim,true); end if;
   select count(*) into n from mother_products;
   assert n=(case when i=1 then 2100 when i=3 then 0 else 1050 end);
   if i>1 then assert not exists(select from mother_products where organization_id<>a); end if;
 end loop;
end $$;
rollback;
