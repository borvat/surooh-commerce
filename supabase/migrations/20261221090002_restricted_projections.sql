-- Five projections expose smaller row shapes than their source records.
-- Keep base-table grants restricted. Only authenticated users can call
-- the parameterless helpers, in a schema outside the PostgREST search path.
alter function public.assign_mother_platform_code() set search_path = '';
alter function public.mother_available(public.mother_products) set search_path = '';

create function commerce_private.read_channel_summary()
returns table (
  id uuid,
  organization_id uuid,
  name text,
  store_name text,
  provider text,
  account_label text,
  status text,
  sync_status text,
  sync_error text,
  last_order_sync_at timestamptz,
  last_auto_sync_at timestamptz,
  sync_sources jsonb,
  is_demo boolean,
  active boolean
) language sql stable security definer set search_path = '' as $$
 select projection.* from (
    SELECT id,
    organization_id,
    name,
    store_name,
    provider,
    account_label,
    status,
    sync_status,
        CASE
            WHEN public.may_manage_store(id) THEN sync_error
            ELSE NULL::text
        END AS sync_error,
    last_order_sync_at,
    last_auto_sync_at,
    sync_sources,
    is_demo,
    active
   FROM public.sales_channels
  WHERE public.is_org_member(organization_id) AND (public.section_allowed(organization_id, 'القنوات'::text) OR public.section_allowed(organization_id, 'الرئيسية'::text) OR public.section_allowed(organization_id, 'الطلبات'::text) OR public.section_allowed(organization_id, 'المالية'::text))
 ) projection where (select auth.uid()) is not null
$$;
revoke all on function commerce_private.read_channel_summary() from public,anon,authenticated;
grant execute on function commerce_private.read_channel_summary() to authenticated;
create or replace view public.channel_summary with (security_invoker=true, security_barrier=true) as
 select * from commerce_private.read_channel_summary();
revoke all on public.channel_summary from public,anon;

create function commerce_private.read_company_directory()
returns table (
  organization_id uuid,
  user_id uuid,
  role public.app_role,
  created_at timestamptz,
  last_seen_at timestamptz,
  staff_code text,
  email text,
  display_name text,
  disabled boolean,
  sections text[],
  assignment_pending boolean
) language sql stable security definer set search_path = '' as $$
 select projection.* from (
    SELECT m.organization_id,
    m.user_id,
    m.role,
    m.created_at,
    m.last_seen_at,
    m.staff_code,
    p.email,
    p.display_name,
    COALESCE(ms.disabled, false) AS disabled,
    ARRAY( SELECT s.s
           FROM unnest(ARRAY['الرئيسية'::text, 'المنتجات'::text, 'الطلبات'::text, 'المستودع'::text, 'القنوات'::text, 'التجار'::text, 'المالية'::text, 'المستخدمون'::text, 'الدردشة'::text, 'الإعدادات'::text]) s(s)
          WHERE public.section_for_member(m.organization_id, m.user_id, s.s)) AS sections,
    m.role = 'admin'::public.app_role AND (EXISTS ( SELECT
           FROM public.sales_channels c
          WHERE c.organization_id = m.organization_id AND NOT c.is_demo)) AND NOT (EXISTS ( SELECT
           FROM public.sales_channels c
          WHERE c.organization_id = m.organization_id AND NOT c.is_demo AND c.supervisor_id = m.user_id)) AS assignment_pending
   FROM public.organization_members m
     LEFT JOIN public.profiles p ON p.id = m.user_id
     LEFT JOIN public.member_status ms USING (organization_id, user_id)
  WHERE public.is_org_member(m.organization_id) AND (m.user_id = (select auth.uid()) OR public.section_allowed(m.organization_id, 'المستخدمون'::text))
 ) projection where (select auth.uid()) is not null
$$;
revoke all on function commerce_private.read_company_directory() from public,anon,authenticated;
grant execute on function commerce_private.read_company_directory() to authenticated;
create or replace view public.company_directory with (security_invoker=true, security_barrier=true) as
 select * from commerce_private.read_company_directory();
revoke all on public.company_directory from public,anon;

create function commerce_private.read_member_activity()
returns table (
  id text,
  organization_id uuid,
  actor uuid,
  entity text,
  entity_id text,
  action text,
  created_at timestamptz
) language sql stable security definer set search_path = '' as $$
 select projection.* from (
    SELECT id::text AS id,
    organization_id,
    user_id AS actor,
    entity,
    entity_id,
    action,
    created_at
   FROM public.audit_log
  WHERE organization_id in (select commerce_private.companies('المستخدمون')) OR organization_id in (select commerce_private.companies(null)) AND user_id = (select auth.uid())
 ) projection where (select auth.uid()) is not null
$$;
revoke all on function commerce_private.read_member_activity() from public,anon,authenticated;
grant execute on function commerce_private.read_member_activity() to authenticated;
create or replace view public.member_activity with (security_invoker=true, security_barrier=true) as
 select * from commerce_private.read_member_activity();
revoke all on public.member_activity from public,anon;

create function commerce_private.read_chat_contacts()
returns table (
  organization_id uuid,
  user_id uuid,
  role public.app_role,
  last_seen_at timestamptz,
  name text
) language sql stable security definer set search_path = '' as $$
 select projection.* from (
    SELECT m.organization_id,
    m.user_id,
    m.role,
    m.last_seen_at,
    COALESCE(NULLIF(p.display_name, ''::text), split_part(p.email, '@'::text, 1), m.staff_code) AS name
   FROM public.organization_members m
     LEFT JOIN public.profiles p ON p.id = m.user_id
     LEFT JOIN public.member_status s USING (organization_id, user_id)
     LEFT JOIN public.section_permissions g ON g.organization_id = m.organization_id AND g.user_id = m.user_id AND g.section = 'الدردشة'::text
  WHERE public.section_allowed(m.organization_id, 'الدردشة'::text) AND NOT COALESCE(s.disabled, false) AND (m.role <> 'admin'::public.app_role OR (EXISTS ( SELECT
           FROM public.sales_channels c
          WHERE c.organization_id = m.organization_id AND NOT c.is_demo AND c.supervisor_id = m.user_id)) OR NOT (EXISTS ( SELECT
           FROM public.sales_channels c
          WHERE c.organization_id = m.organization_id AND NOT c.is_demo))) AND (m.role = 'owner'::public.app_role OR COALESCE(g.allowed, true))
 ) projection where (select auth.uid()) is not null
$$;
revoke all on function commerce_private.read_chat_contacts() from public,anon,authenticated;
grant execute on function commerce_private.read_chat_contacts() to authenticated;
create or replace view public.chat_contacts with (security_invoker=true, security_barrier=true) as
 select * from commerce_private.read_chat_contacts();
revoke all on public.chat_contacts from public,anon;

create function commerce_private.read_display_preferences()
returns table (
  organization_id uuid,
  language text,
  currency text,
  reporting_rate numeric(14,6),
  rate_date date,
  notifications boolean
) language sql stable security definer set search_path = '' as $$
 select projection.* from (
    SELECT organization_id,
    language,
    currency,
    reporting_rate,
    rate_date,
    notifications
   FROM public.platform_settings
  WHERE public.is_org_member(organization_id)
 ) projection where (select auth.uid()) is not null
$$;
revoke all on function commerce_private.read_display_preferences() from public,anon,authenticated;
grant execute on function commerce_private.read_display_preferences() to authenticated;
create or replace view public.display_preferences with (security_invoker=true, security_barrier=true) as
 select organization_id, language, currency, reporting_rate::numeric(14,6) as reporting_rate, rate_date, notifications
 from commerce_private.read_display_preferences();
revoke all on public.display_preferences from public,anon;
