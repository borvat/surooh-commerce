-- Platform default grants must not be required for a fresh database.
begin;
do $$
declare
  missing text;
begin
  select string_agg(tablename, ', ' order by tablename) into missing from pg_tables
  where schemaname='public' and not rowsecurity;
  assert missing is null, 'RLS missing: ' || missing;
  select string_agg(p.proname, ', ' order by p.proname) into missing from pg_proc p
  where p.pronamespace='public'::regnamespace and p.prosecdef and has_function_privilege('anon',p.oid,'execute');
  assert missing is null, 'Anonymous RPC access: ' || missing;
  select string_agg(t, ', ' order by t) into missing from unnest(array[
    'bol_readonly_records','channel_summary','channel_sync_runs','chat_messages','company_invoicing',
    'display_preferences','company_directory','chat_inbox','chat_contacts','member_activity','mother_activity',
    'mother_child_offers','mother_composite_lines','mother_products','mother_stock_ledger','order_workflow',
    'order_workflow_lines','organization_members','profiles','purchase_orders','retail_invoice_requests',
    'return_inspections','sales_channels','seller_documents','store_activity','supplier_attachments',
    'supplier_invoices','supplier_payments','supplier_product_prices','suppliers','vat_invoices',
    'warehouse_counts','warehouse_locations','warehouses']) t
  where not has_table_privilege('authenticated','public.'||t,'select');
  assert missing is null, 'Missing RLS-protected read grants: ' || missing;
  assert not has_schema_privilege('anon','commerce_private','usage');
  assert not exists (select from pg_class where relnamespace='public'::regnamespace and relkind='v'
      and not coalesce(reloptions @> array['security_invoker=true'],false)), 'View must run as caller';
  assert not exists (select from pg_proc where pronamespace='commerce_private'::regnamespace
      and has_function_privilege('anon',oid,'execute')), 'Anonymous projection access';
  assert not has_table_privilege('authenticated','public.channel_credentials','select');
  assert not has_table_privilege('authenticated','public.bol_readonly_records','insert,update,delete');
  assert has_table_privilege('service_role','public.channel_credentials','select');
  assert has_table_privilege('service_role','public.sales_channels','select');
  assert has_table_privilege('service_role','public.bol_readonly_records','select');
  assert has_table_privilege('service_role','public.bol_readonly_records','insert');
  assert has_table_privilege('service_role','public.bol_readonly_records','update');
end $$;
rollback;
