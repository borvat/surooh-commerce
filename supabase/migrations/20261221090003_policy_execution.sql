-- Resolve the JWT subject once per statement, even for large teams.
alter policy own_read_marker on public.chat_reads using
 (user_id=(select auth.uid()) and public.may_read_thread(organization_id,thread_id));
alter policy requests_scope on public.institution_requests using
 (requested_by=(select auth.uid()) or public.has_org_role(organization_id,array['owner']::public.app_role[]));
alter policy own_status on public.member_status using
 (user_id=(select auth.uid()) or public.section_allowed(organization_id,'المستخدمون'));
alter policy member_access on public.organization_members using
 (user_id=(select auth.uid()) or public.section_allowed(organization_id,'المستخدمون'));
alter policy own_permissions on public.section_permissions using
 (user_id=(select auth.uid()) or public.section_allowed(organization_id,'المستخدمون'));
alter policy "own roles or admin" on public.user_roles using
 (user_id=(select auth.uid()) or public.has_role((select auth.uid()),'admin'::public.app_role));
alter policy "profiles read" on public.profiles using
 (id=(select auth.uid()) or exists(select from public.organization_members a
   join public.organization_members b using(organization_id)
   where a.user_id=(select auth.uid()) and b.user_id=profiles.id));

-- FOR ALL write rules also applied to every SELECT, duplicating the member
-- check. Retain the single read rule and every restrictive policy. Split
-- exactly the known authenticated write rules, preserving both expressions
-- (including any stricter installation-specific check) and existing grants.
do $$
declare p record;
begin
 for p in
   select tablename,policyname,qual,with_check from pg_policies
   where schemaname='public' and cmd='ALL' and permissive='PERMISSIVE'
    and roles=array['authenticated']::name[] and qual is not null and with_check is not null
    and (tablename,policyname) in (
      ('bol_accounts','bol_accounts_write'),('institution_requests','institution_requests_write'),
      ('member_status','member_status_write'),('mother_account_policies','mother_account_policies_write'),
      ('mother_child_offers','mother_child_write'),('mother_composite_lines','mother_composite_write'),
      ('mother_products','mother_products_write'),('mother_recipe_lines','mother_recipe_write'),
      ('mother_reference_aliases','mother_reference_aliases_write'),
      ('mother_reference_review_queue','mother_reference_review_queue_write'),
      ('order_workflow','order_workflow_write'),('order_workflow_lines','order_workflow_lines_write'),
      ('platform_settings','platform_settings_write'),('product_families','admins write families'),
      ('section_permissions','section_permissions_write'),('supplier_invoices','supplier_invoices_write'),
      ('supplier_payments','supplier_payments_write'),('supplier_product_prices','supplier_product_prices_write'),
      ('warehouse_counts','warehouse_counts_write'))
 loop
   execute format('create policy %I on public.%I for insert to authenticated with check (%s)',
     p.policyname||'_insert',p.tablename,p.with_check);
   execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
     p.policyname||'_update',p.tablename,p.qual,p.with_check);
   execute format('create policy %I on public.%I for delete to authenticated using (%s)',
     p.policyname||'_delete',p.tablename,p.qual);
   execute format('drop policy %I on public.%I',p.policyname,p.tablename);
 end loop;
end $$;
