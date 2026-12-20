-- Move checks that depend only on this request's user and company out
-- of the row scan. Each IN subquery is evaluated again on each statement.
-- This does not cache permissions in tokens or change any mutation grants.
create schema if not exists commerce_private;
revoke all on schema commerce_private from public, anon, authenticated;
grant usage on schema commerce_private to authenticated;

create function commerce_private.companies(_section text, _action text default 'read')
returns setof uuid language sql stable security definer set search_path = '' as $$
 select m.organization_id
 from public.organization_members m
 where m.user_id=(select auth.uid())
   and case
     when _section is not null then public.section_allowed(m.organization_id,_section)
     when _action='read' then public.is_org_member(m.organization_id)
     when _action='operate' then public.can_operate(m.organization_id)
     when _action='purchase' then public.can_purchase(m.organization_id)
     else false end
$$;
revoke all on function commerce_private.companies(text,text) from public,anon,authenticated;
grant execute on function commerce_private.companies(text,text) to authenticated;

-- Old FOR ALL policies also participate in SELECT. Preserve their original
-- can_operate/can_purchase conditions and leave WITH CHECK in place.
do $$
declare t text; section text; reader text; writer text; op text;
begin
 for t,section,reader,writer,op in select * from (values
 ('mother_products','المنتجات','mother_products_read','mother_products_write','operate'),
 ('mother_child_offers','المنتجات','mother_child_offers_read','mother_child_write','operate'),
 ('mother_composite_lines','المنتجات','mother_composite_read','mother_composite_write','operate'),
 ('mother_activity','المنتجات','mother_activity_read',null,null),
 ('mother_stock_ledger','المنتجات','mother_stock_ledger_read',null,null),
 ('order_workflow','الطلبات','order_workflow_read','order_workflow_write','operate'),
 ('order_workflow_lines','الطلبات','order_workflow_lines_read','order_workflow_lines_write','operate'),
 ('supplier_product_prices','التجار','supplier_product_prices_read','supplier_product_prices_write','purchase'),
 ('warehouse_counts','المستودع','warehouse_counts_read','warehouse_counts_write','operate'),
 ('warehouse_locations','المستودع','warehouse_locations_read',null,null)
 ) as p(t,s,r,w,o) loop
   execute format('alter policy %I on public.%I using
     (organization_id in (select commerce_private.companies(null)))',reader,t);
   execute format('alter policy section_access on public.%I using
     (organization_id in (select commerce_private.companies(%L)))',t,section);
   if writer is not null then
      execute format('alter policy %I on public.%I using
        (organization_id in (select commerce_private.companies(null,%L)))',writer,t,op);
   end if;
 end loop;
end $$;

alter policy bol_readonly_records_read on public.bol_readonly_records using
 (organization_id in (select commerce_private.companies(null)));
alter policy record_section on public.bol_readonly_records using
 (case when kind='invoice'
  then organization_id in (select commerce_private.companies('المالية'))
  else organization_id in (select commerce_private.companies('الطلبات')) end);
alter policy read_documents on public.seller_documents using
 (organization_id in (select commerce_private.companies('المالية')));
