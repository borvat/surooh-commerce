-- Read-only operational projections for the current organization. The Sync Engine owns every mutation.
-- No credential data, upstream bodies, cursor or lease token are exposed.
create index if not exists sync_control_org_jobs on public.sync_jobs(organization_id,created_at desc,id desc);
create index if not exists sync_control_org_listings on public.channel_listings(organization_id,channel_id,id) where active;

-- Credentials are inaccessible to the browser. Return only a scoped boolean.
create function public.sync_control_connections()
returns table(channel_id uuid, verified boolean)
language sql stable security definer set search_path=public as $$
  select s.id, (s.status='connected' and s.retailer_id is not null and exists(
    select 1 from public.channel_credentials c where c.channel_id=s.id and c.organization_id=s.organization_id
      and c.status='verified' and c.bound_retailer_id=s.retailer_id
  ))
  from public.sales_channels s where s.organization_id=public.current_org_id()
    and public.is_org_member(s.organization_id) and s.provider='bol'
$$;
revoke execute on function public.sync_control_connections() from public,anon;
grant execute on function public.sync_control_connections() to authenticated;

-- Normalize the old preview's reason order: an FBB offer is always remote-only.
-- An unbound credential must never produce an actionable FBR suggestion even if
-- a legacy channel status says connected.
create view public.v_sync_control_reconciliation with (security_invoker=true) as
select p.id,p.organization_id,p.channel_id,c.code,
  coalesce(nullif(c.retailer_name,''),nullif(c.account_label,''),c.name) as account_name,
  p.external_offer_id,p.external_ean,p.product_sku,p.fulfillment_method,p.mapping_status,p.observed_qty,
  case when v.verified and p.fulfillment_method='FBR' then p.desired_qty end as desired_qty,
  p.observed_reference,case when v.verified and p.fulfillment_method='FBR' then p.desired_reference end as desired_reference,
  p.last_synced_at,
  case when p.fulfillment_method='FBB' then 'FBB'
    when not coalesce(v.verified,false) then 'ACCOUNT_UNVERIFIED' else p.reason end as reason
from public.v_sync_preview p
join public.sales_channels c on c.id=p.channel_id and c.organization_id=p.organization_id
join public.channel_listings l on l.id=p.id and l.channel_id=p.channel_id and l.organization_id=p.organization_id
left join public.sync_control_connections() v on v.channel_id=p.channel_id
where p.organization_id=public.current_org_id() and c.provider='bol' and c.active and not c.is_demo and l.active;
revoke all on public.v_sync_control_reconciliation from public,anon;
grant select on public.v_sync_control_reconciliation to authenticated;

-- Keep connection, freshness, and execution state separate. Counts are active offer rows, not products.
create view public.v_sync_control_accounts with (security_invoker=true) as
with channels as materialized (
  select s.id,s.organization_id,s.code,coalesce(nullif(s.retailer_name,''),nullif(s.account_label,''),s.name) as account_name,
    s.active,s.is_demo,s.last_product_sync_at,s.bol_import_state,s.bol_fbb_state,s.bol_fbb_synced_at,
    coalesce(c.verified,false) as verified, public.has_org_role(s.organization_id,array['admin']::public.app_role[]) as can_manage
  from public.sales_channels s left join public.sync_control_connections() c on c.channel_id=s.id
  where s.organization_id=public.current_org_id() and s.provider='bol'
), counts as (
  select p.channel_id,count(*)::int as offers,
    count(*) filter(where p.reason='MATCHED')::int as matched,
    count(*) filter(where p.reason='DRIFT')::int as drift,
    count(*) filter(where p.reason not in ('MATCHED','DRIFT','FBB','INACTIVE'))::int as review,
    count(*) filter(where p.reason='FBB')::int as fbb_excluded
  from public.v_sync_control_reconciliation p
  group by p.channel_id
), projected as (
  select c.*, j.id as job_id,j.state as job_state,j.phase as job_phase,j.attempt as job_attempt,
    j.available_at as retry_at,j.lease_until as lease_until,j.updated_at as job_updated_at,j.error_code,
    (coalesce(j.state in ('queued','running','retry_wait','awaiting_confirmation'),false)) as job_active,
    case when c.last_product_sync_at is null then 'never'
      when c.last_product_sync_at<now()-interval '24 hours' then 'stale'
      when c.bol_import_state<>'succeeded' then 'not_current' else 'fresh' end as freshness,
    coalesce(n.offers,0) offers,coalesce(n.matched,0) matched,coalesce(n.drift,0) drift,
    coalesce(n.review,0) review,coalesce(n.fbb_excluded,0) fbb_excluded
  from channels c
  left join counts n on n.channel_id=c.id
  left join lateral (
    select x.id,x.state,x.phase,x.attempt,x.available_at,x.lease_until,x.updated_at,x.error_code
    from public.sync_jobs x where x.channel_id=c.id and x.organization_id=c.organization_id
    order by x.created_at desc,x.id desc limit 1
  ) j on true
), classified as (
  select p.*,
    case when p.is_demo then 'DEMO'
      when not p.active and p.job_active then 'DISABLED_PENDING'
      when not p.active then 'DISABLED'
      when not p.verified then 'UNVERIFIED'
      when p.job_state='awaiting_confirmation' then 'CONFIRM_EMPTY'
      when p.job_state='running' and p.lease_until<=now() then 'LEASE_EXPIRED'
      when p.job_state='retry_wait' and p.retry_at<=now() then 'RETRY_READY'
      when p.job_state='failed' then 'FAILED'
      when p.job_state='partial' then 'PARTIAL'
      when p.job_state='retry_wait' then 'RETRY_WAIT'
      when p.job_state='running' then 'RUNNING'
      when p.job_state='queued' then 'QUEUED'
      when p.freshness in ('stale','never','not_current') then 'STALE_DATA'
      when p.drift>0 then 'DRIFT'
      when p.review>0 then 'REVIEW'
      else 'HEALTHY' end as health
  from projected p
)
select c.*,
  case when health in ('DISABLED_PENDING','UNVERIFIED','CONFIRM_EMPTY','LEASE_EXPIRED','FAILED') then 1
    when health in ('RETRY_READY','PARTIAL','STALE_DATA') then 2
    when health in ('DRIFT','REVIEW') then 3
    when health in ('QUEUED','RETRY_WAIT','RUNNING') then 4
    when health='HEALTHY' then 5 else 6 end as priority,
  health in ('DISABLED_PENDING','UNVERIFIED','CONFIRM_EMPTY','LEASE_EXPIRED','FAILED','RETRY_READY','PARTIAL','STALE_DATA','DRIFT','REVIEW') as needs_attention
from classified c;
revoke all on public.v_sync_control_accounts from public,anon;
grant select on public.v_sync_control_accounts to authenticated;

-- Whole-organization KPIs plus filtered page and five highest-priority alerts in ONE read snapshot.
create function public.sync_control_overview(_filter text default 'ALL', _search text default '', _page integer default 0)
returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare result jsonb;
begin
  if _filter is null or _filter not in ('ALL','ATTENTION','ACTIVE','HEALTHY','INACTIVE') or
    _page is null or _page<0 or _page>10000 or _search is null or length(_search)>100 then raise exception 'Invalid control center filter'; end if;
  with all_rows as materialized (select * from public.v_sync_control_accounts),
  filtered as materialized (
    select * from all_rows a
    where (_filter='ALL' or (_filter='ATTENTION' and a.needs_attention) or (_filter='ACTIVE' and a.job_active)
      or (_filter='HEALTHY' and a.health='HEALTHY') or (_filter='INACTIVE' and (not a.active or a.is_demo)))
      and (length(trim(_search))=0 or strpos(lower(a.code||' '||a.account_name),lower(trim(_search)))>0)
  ), page_rows as (
    select * from filtered order by priority,code,id limit 15 offset _page*15
  ), alert_rows as (
    select * from all_rows where needs_attention order by priority,job_updated_at desc nulls last,code,id limit 5
  )
  select jsonb_build_object('as_of',now(),
    'summary', (select jsonb_build_object(
      'accounts',count(*) filter(where active and not is_demo),
      'verified',count(*) filter(where active and not is_demo and verified),
      'active_jobs',count(*) filter(where job_active),
      'attention',count(*) filter(where needs_attention),
      'fresh',count(*) filter(where active and not is_demo and freshness='fresh'),
      'drift',coalesce(sum(drift),0),'review',coalesce(sum(review),0),
      'offers',coalesce(sum(offers),0),'matched',coalesce(sum(matched),0),'fbb_excluded',coalesce(sum(fbb_excluded),0)
    ) from all_rows),
    'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.priority,p.code,p.id) from page_rows p),'[]'::jsonb),
    'alerts',coalesce((select jsonb_agg(to_jsonb(a) order by a.priority,a.job_updated_at desc nulls last,a.code,a.id) from alert_rows a),'[]'::jsonb),
    'count',(select count(*) from filtered)
  ) into result;
  return result;
end $$;

-- History: only safe fields, newest first; arbitrary channel IDs cannot widen the current-org scope.
create function public.sync_control_jobs(_channel uuid default null,_filter text default 'ALL',_search text default '',_page integer default 0)
returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare result jsonb;
begin
  if _filter is null or _filter not in ('ALL','ACTIVE','ATTENTION','queued','running','retry_wait','awaiting_confirmation','succeeded','partial','failed','cancelled')
    or _page is null or _page<0 or _page>10000 or _search is null or length(_search)>100 then raise exception 'Invalid job filter'; end if;
  with filtered as materialized (
    select j.id,j.channel_id,c.code,coalesce(nullif(c.retailer_name,''),nullif(c.account_label,''),c.name) as account_name,
      j.state,j.phase,j.attempt,j.available_at,j.lease_until,j.created_at,j.updated_at,j.finished_at,j.error_code,
      j.catalog_processed,j.catalog_failed,j.catalog_stale,
      case when jsonb_typeof(j.snapshot_result->'imported')='number' then (j.snapshot_result->>'imported')::int else null end as imported
    from public.sync_jobs j join public.sales_channels c on c.id=j.channel_id and c.organization_id=j.organization_id
    where j.organization_id=public.current_org_id() and c.provider='bol'
      and (_channel is null or j.channel_id=_channel)
      and (_filter='ALL' or j.state=_filter
        or (_filter='ACTIVE' and j.state in ('queued','running','retry_wait','awaiting_confirmation'))
        or (_filter='ATTENTION' and (j.state in ('partial','failed','awaiting_confirmation')
          or (j.state='running' and j.lease_until<=now()) or (j.state='retry_wait' and j.available_at<=now()))))
      and (length(trim(_search))=0 or strpos(lower(c.code||' '||coalesce(c.retailer_name,c.account_label,c.name)||' '||j.id::text),lower(trim(_search)))>0)
  ), page_rows as (select * from filtered order by created_at desc,id desc limit 20 offset _page*20)
  select jsonb_build_object('as_of',now(),'count',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc,p.id desc) from page_rows p),'[]'::jsonb)) into result;
  return result;
end $$;

-- Cross-account reconciliation: active listings on active real Bol accounts only.
-- Excluded FBB rows are displayed only by explicit selection or ALL, and never in the review queue by reason.
create function public.sync_control_drift(_channel uuid default null,_filter text default 'DRIFT',_search text default '',_page integer default 0)
returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare result jsonb;
begin
  if _filter is null or _filter not in ('ALL','DRIFT','REVIEW','MATCHED','FBB','UNKNOWN_REMOTE','UNCONFIRMED','NO_STOCK_MODEL','STALE_SNAPSHOT','MISSING_MASTER_REFERENCE','ACCOUNT_UNVERIFIED')
    or _page is null or _page<0 or _page>10000 or _search is null or length(_search)>100 then raise exception 'Invalid drift filter'; end if;
  with filtered as materialized (
    select p.id,p.channel_id,p.code,p.account_name,p.external_offer_id,p.external_ean,p.product_sku,p.fulfillment_method,
      p.mapping_status,p.observed_qty,p.desired_qty,p.observed_reference,p.desired_reference,p.last_synced_at,p.reason
    from public.v_sync_control_reconciliation p
    where (_channel is null or p.channel_id=_channel)
      and (_filter='ALL' or p.reason=_filter or (_filter='REVIEW' and p.reason not in ('MATCHED','DRIFT','FBB','INACTIVE')))
      and (length(trim(_search))=0 or strpos(lower(concat_ws(' ',p.external_offer_id,p.external_ean,p.product_sku,p.code,p.account_name)),lower(trim(_search)))>0)
  ), page_rows as (select * from filtered order by code,channel_id,id limit 25 offset _page*25)
  select jsonb_build_object('as_of',now(),'count',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.code,p.channel_id,p.id) from page_rows p),'[]'::jsonb)) into result;
  return result;
end $$;

revoke execute on function public.sync_control_overview(text,text,integer),
  public.sync_control_jobs(uuid,text,text,integer),public.sync_control_drift(uuid,text,text,integer) from public,anon;
grant execute on function public.sync_control_overview(text,text,integer),
  public.sync_control_jobs(uuid,text,text,integer),public.sync_control_drift(uuid,text,text,integer) to authenticated;
