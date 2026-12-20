-- Owner must satisfy admin checks (bol RPCs required admin only; owner save
-- verified credentials but set_channel_status/upsert_bol_offers rejected).
create or replace function public.has_org_role(_org uuid, _roles public.app_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = _org and user_id = auth.uid()
      and (role = any(_roles) or (role = 'owner' and 'admin' = any(_roles)))
  )
$$;
-- Self-heal channels whose credentials already verified but status lagged.
update public.sales_channels sc set status = 'connected', is_demo = false
from public.channel_credentials cc
where cc.channel_id = sc.id and cc.status = 'verified' and sc.status <> 'connected';
