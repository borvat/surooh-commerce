-- Surooh Sync Engine v1: durable, operator-driven, read-only Bol integration.
-- Jobs and events expose metadata only. Never persist tokens, secrets or upstream errors here.
create table public.sync_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  channel_id uuid not null,
  request_id uuid not null,
  requested_by uuid not null,
  updated_by uuid not null,
  credential_version uuid not null,
  retailer_id text not null,
  force_catalog boolean not null default false,
  confirm_empty boolean not null default false,
  phase text not null default 'snapshot' check (phase in ('snapshot','catalog')),
  state text not null default 'queued' check (state in ('queued','running','retry_wait','awaiting_confirmation','succeeded','partial','failed','cancelled')),
  attempt integer not null default 0 check (attempt between 0 and 4),
  lease_token uuid,
  lease_until timestamptz,
  import_run_id uuid,
  snapshot_at timestamptz,
  catalog_cursor uuid,
  catalog_processed integer not null default 0 check(catalog_processed>=0),
  catalog_failed integer not null default 0 check(catalog_failed>=0),
  catalog_stale integer not null default 0 check(catalog_stale>=0),
  snapshot_result jsonb,
  error_code text,
  available_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  unique(channel_id,request_id),
  unique(id,channel_id,organization_id),
  foreign key(channel_id,organization_id) references public.sales_channels(id,organization_id),
  constraint sync_job_lease check ((state='running' and lease_token is not null and lease_until is not null)
    or (state<>'running' and lease_token is null and lease_until is null)),
  constraint sync_job_finish check ((state in ('succeeded','partial','failed','cancelled')) = (finished_at is not null))
);
create unique index sync_one_active_per_channel on public.sync_jobs(channel_id)
  where state in ('queued','running','retry_wait','awaiting_confirmation');
create index sync_history on public.sync_jobs(organization_id,channel_id,created_at desc,id desc);
create index sync_ready on public.sync_jobs(available_at) where state in ('queued','retry_wait');
-- Coalesced clicks keep their own idempotency key even after the shared job finishes.
create table public.sync_job_requests (
  channel_id uuid not null,
  organization_id uuid not null,
  request_id uuid not null,
  job_id uuid not null,
  force_catalog boolean not null,
  primary key(channel_id,request_id),
  foreign key(job_id,channel_id,organization_id) references public.sync_jobs(id,channel_id,organization_id)
);
alter table public.sync_job_requests enable row level security;
revoke all on public.sync_job_requests from public,anon,authenticated;
create table public.sync_job_events (
  id bigint generated always as identity primary key,
  job_id uuid not null,
  channel_id uuid not null,
  organization_id uuid not null,
  actor_id uuid not null,
  phase text not null,
  state text not null,
  attempt integer not null,
  error_code text,
  catalog_processed integer not null,
  catalog_failed integer not null,
  catalog_stale integer not null,
  created_at timestamptz not null default now(),
  foreign key(job_id,channel_id,organization_id) references public.sync_jobs(id,channel_id,organization_id)
);
create index sync_event_history on public.sync_job_events(job_id,id desc);
alter table public.sync_jobs enable row level security;
alter table public.sync_job_events enable row level security;
revoke all on public.sync_jobs,public.sync_job_events from public,anon,authenticated;
-- Only public job metadata (never the execution fence or credential revision).
grant select(id,organization_id,channel_id,request_id,requested_by,force_catalog,phase,state,attempt,
  lease_until,snapshot_at,catalog_cursor,catalog_processed,catalog_failed,catalog_stale,snapshot_result,error_code,
  available_at,created_at,updated_at,finished_at) on public.sync_jobs to authenticated;
grant select on public.sync_job_events to authenticated;
grant select,insert,update on public.sync_jobs to service_role;
grant select,insert on public.sync_job_events to service_role;
create policy sync_jobs_member_read on public.sync_jobs for select to authenticated using(public.is_org_member(organization_id));
create policy sync_events_member_read on public.sync_job_events for select to authenticated using(public.is_org_member(organization_id));

create function public.sync_record_event() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.sync_job_events(job_id,channel_id,organization_id,actor_id,phase,state,attempt,error_code,
    catalog_processed,catalog_failed,catalog_stale)
  values(new.id,new.channel_id,new.organization_id,new.updated_by,new.phase,new.state,new.attempt,new.error_code,
    new.catalog_processed,new.catalog_failed,new.catalog_stale);
  return new;
end $$;
create trigger sync_job_event after insert or update on public.sync_jobs for each row execute function public.sync_record_event();

-- Every operation locks the same channel first; no competing job can commit on a stale lease.
create function public.sync_lock_job(_actor uuid,_channel uuid,_job uuid) returns public.sync_jobs
language plpgsql security definer set search_path=public as $$
declare ch public.sales_channels; j public.sync_jobs;
begin
  ch:=public.bol_lock_channel(_actor,_channel);
  select * into j from public.sync_jobs where id=_job and channel_id=_channel and organization_id=ch.organization_id for update;
  if not found then raise exception 'Sync job not found or access denied'; end if;
  return j;
end $$;

create function public.sync_enqueue(_actor uuid,_channel uuid,_request uuid,_force boolean default false)
returns uuid language plpgsql security definer set search_path=public as $$
declare ch public.sales_channels; cr public.channel_credentials; j public.sync_jobs; req public.sync_job_requests;
begin
  ch:=public.bol_lock_channel(_actor,_channel);
  select * into req from public.sync_job_requests where channel_id=_channel and request_id=_request;
  if found then
    if req.force_catalog is distinct from _force then raise exception 'Idempotency key reused with different options'; end if;
    return req.job_id;
  end if;
  select * into cr from public.channel_credentials where channel_id=_channel and organization_id=ch.organization_id;
  perform public.bol_assert_connection(_actor,_channel,cr.credential_version,cr.bound_retailer_id);
  select * into j from public.sync_jobs where channel_id=_channel and state in ('queued','running','retry_wait','awaiting_confirmation');
  if found then
    -- A force refresh must not silently coalesce into a non-force job.
    if j.force_catalog is distinct from _force then raise exception 'Finish or cancel the active sync before changing options'; end if;
  else
    insert into public.sync_jobs(organization_id,channel_id,request_id,requested_by,updated_by,credential_version,retailer_id,force_catalog)
    values(ch.organization_id,_channel,_request,_actor,_actor,cr.credential_version,cr.bound_retailer_id,_force) returning id into j.id;
  end if;
  insert into public.sync_job_requests(channel_id,organization_id,request_id,job_id,force_catalog)
    values(_channel,ch.organization_id,_request,j.id,_force);
  return j.id;
end $$;

-- A lease expires after thirty minutes; retry attempts are per phase/batch, not per whole catalog.
create function public.sync_claim(_actor uuid,_channel uuid,_job uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare j public.sync_jobs; run uuid; ch public.sales_channels;
begin
  j:=public.sync_lock_job(_actor,_channel,_job);
  if j.state not in ('queued','retry_wait','running') or
    (j.state='running' and j.lease_until>now()) or (j.state='retry_wait' and j.available_at>now()) then
    return jsonb_build_object('claimed',false,'state',j.state);
  end if;
  -- Fail closed if credentials were rotated or a newer snapshot superseded this job.
  select * into ch from public.sales_channels where id=_channel;
  if ch.status<>'connected' or ch.is_demo or ch.retailer_id is distinct from j.retailer_id or not exists(
    select 1 from public.channel_credentials c where c.channel_id=_channel and c.organization_id=j.organization_id
      and c.credential_version=j.credential_version and c.bound_retailer_id=j.retailer_id and c.status='verified')
    or (j.phase='catalog' and (ch.last_product_sync_at is distinct from j.snapshot_at or ch.bol_import_state<>'succeeded')) then
    update public.sync_jobs set state='failed',error_code='CONNECTION_OR_SNAPSHOT_CHANGED',lease_token=null,lease_until=null,
      finished_at=now(),updated_at=now(),updated_by=_actor where id=j.id;
    return jsonb_build_object('claimed',false,'state','failed');
  end if;
  if j.attempt>=4 then
    if j.phase='snapshot' and j.import_run_id is not null then
      perform public.bol_fail_import(_actor,_channel,j.import_run_id,'Sync job attempts exhausted');
    end if;
    update public.sync_jobs set state='failed',error_code='LEASE_EXHAUSTED',lease_token=null,lease_until=null,
      finished_at=now(),updated_by=_actor,updated_at=now() where id=j.id;
    return jsonb_build_object('claimed',false,'state','failed');
  end if;
  if j.phase='snapshot' then
    -- A legacy import may still own the channel; do not steal its lease.
    if ch.bol_import_state='running' and ch.bol_import_started_at>now()-interval '30 minutes' then
      return jsonb_build_object('claimed',false,'state',j.state);
    end if;
    run:=public.bol_begin_import(_actor,_channel,j.credential_version,j.retailer_id);
  end if;
  update public.sync_jobs set state='running',attempt=attempt+1,lease_token=gen_random_uuid(),
    lease_until=now()+interval '30 minutes',import_run_id=coalesce(run,import_run_id),updated_at=now(),
    updated_by=_actor,error_code=null where id=j.id returning * into j;
  return jsonb_build_object('claimed',true,'state',j.state,'phase',j.phase,'lease',j.lease_token,
    'version',j.credential_version,'retailer',j.retailer_id,'snapshotAt',j.snapshot_at,'cursor',j.catalog_cursor,
    'force',j.force_catalog);
end $$;

create function public.sync_assert_lease(_actor uuid,_channel uuid,_job uuid,_lease uuid,_phase text default null)
returns public.sync_jobs language plpgsql security definer set search_path=public as $$
declare j public.sync_jobs; ch public.sales_channels;
begin
  j:=public.sync_lock_job(_actor,_channel,_job);
  if j.state<>'running' or _lease is null or j.lease_token is distinct from _lease or j.lease_until<=now()
    or (_phase is not null and j.phase<>_phase) then raise exception 'Sync lease expired or replaced'; end if;
  return j;
end $$;

-- Snapshot application and queue checkpoint commit in the SAME transaction.
create function public.sync_commit_snapshot(_actor uuid,_channel uuid,_job uuid,_lease uuid,
  _info jsonb,_offers jsonb,_inventory jsonb) returns text
language plpgsql security definer set search_path=public as $$
declare j public.sync_jobs; res jsonb; ts timestamptz;
begin
  j:=public.sync_assert_lease(_actor,_channel,_job,_lease,'snapshot');
  perform public.bol_assert_connection(_actor,_channel,j.credential_version,j.retailer_id);
  if _info->>'retailerId' is distinct from j.retailer_id or jsonb_typeof(_offers) is distinct from 'array'
    then raise exception 'Invalid sync snapshot'; end if;
  if jsonb_array_length(_offers)=0 and not j.confirm_empty then
    perform public.bol_fail_import(_actor,_channel,j.import_run_id,'Empty snapshot requires operator confirmation');
    update public.sync_jobs set state='awaiting_confirmation',error_code='EMPTY_SNAPSHOT',lease_token=null,lease_until=null,
      updated_at=now(),updated_by=_actor where id=j.id;
    return 'awaiting_confirmation';
  end if;
  res:=public.bol_apply_snapshot(_actor,_channel,j.credential_version,j.retailer_id,j.import_run_id,_info,_offers,_inventory,j.confirm_empty);
  select last_product_sync_at into ts from public.sales_channels where id=_channel;
  update public.sync_jobs set phase='catalog',state='queued',attempt=0,lease_token=null,lease_until=null,
    snapshot_at=ts,snapshot_result=res,available_at=now(),error_code=null,updated_by=_actor,updated_at=now() where id=j.id;
  return 'queued';
end $$;

-- Catalog keyset selection and checkpoint use the pinned snapshot. No client-provided cursor.
create function public.sync_catalog_rows(_actor uuid,_channel uuid,_job uuid,_lease uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare j public.sync_jobs; ch public.sales_channels;
begin
  j:=public.sync_assert_lease(_actor,_channel,_job,_lease,'catalog');
  ch:=public.bol_assert_connection(_actor,_channel,j.credential_version,j.retailer_id);
  if ch.last_product_sync_at is distinct from j.snapshot_at or ch.bol_import_state<>'succeeded' then raise exception 'Snapshot replaced'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from (
    select l.id,l.external_ean,l.bol_product_id,l.last_synced_at from public.channel_listings l
    where l.channel_id=_channel and l.organization_id=j.organization_id and l.active and l.external_offer_id is not null
      and l.external_ean is not null and l.last_synced_at=j.snapshot_at
      and (j.force_catalog or l.enriched_at is null or l.attrs_synced_at is null)
      and (j.catalog_cursor is null or l.id>j.catalog_cursor) order by l.id limit 30
  ) x),'[]'::jsonb);
end $$;

create function public.sync_commit_catalog(_actor uuid,_channel uuid,_job uuid,_lease uuid,_rows jsonb)
returns text language plpgsql security definer set search_path=public as $$
declare j public.sync_jobs; expected jsonb; res jsonb; n int; cursor_id uuid; state_next text;
begin
  j:=public.sync_assert_lease(_actor,_channel,_job,_lease,'catalog');
  expected:=public.sync_catalog_rows(_actor,_channel,_job,_lease);
  if jsonb_typeof(_rows) is distinct from 'array' then raise exception 'Invalid catalog batch'; end if;
  n:=jsonb_array_length(expected);
  if n<>jsonb_array_length(_rows) or exists(
    select 1 from jsonb_array_elements(expected) with ordinality e(v,i)
    join jsonb_array_elements(_rows) with ordinality r(v,i) using(i)
    where e.v->>'id' is distinct from r.v->>'id' or e.v->>'external_ean' is distinct from r.v->>'ean'
      or (r.v->>'snapshotAt')::timestamptz is distinct from j.snapshot_at
      or jsonb_typeof(r.v->'ok') is distinct from 'boolean'
      or coalesce((r.v->>'force')::boolean,false) is distinct from j.force_catalog
  ) then raise exception 'Catalog batch changed'; end if;
  res:=public.bol_apply_catalog_batch(_actor,_channel,j.credential_version,j.retailer_id,_rows);
  cursor_id:=case when n>0 then (expected->(n-1)->>'id')::uuid else j.catalog_cursor end;
  state_next:=case when n=30 then 'queued'
    when j.catalog_failed+j.catalog_stale+(res->>'failed')::int+(res->>'stale')::int>0 then 'partial' else 'succeeded' end;
  update public.sync_jobs set state=state_next,attempt=0,lease_token=null,lease_until=null,catalog_cursor=cursor_id,
    catalog_processed=catalog_processed+(res->>'processed')::int,catalog_failed=catalog_failed+(res->>'failed')::int,
    catalog_stale=catalog_stale+(res->>'stale')::int,available_at=now(),updated_at=now(),updated_by=_actor,error_code=null,
    finished_at=case when state_next in ('succeeded','partial') then now() else null end where id=j.id;
  return state_next;
end $$;

-- Persist safe error codes, not exception messages. Rate limit delays are never shortened.
create function public.sync_fail(_actor uuid,_channel uuid,_job uuid,_lease uuid,_code text,_retry_after int default 0)
returns text language plpgsql security definer set search_path=public as $$
declare j public.sync_jobs; state_next text; delay_seconds int;
begin
  j:=public.sync_assert_lease(_actor,_channel,_job,_lease);
  if _code not in ('RATE_LIMIT','UPSTREAM_UNAVAILABLE','NETWORK','AUTHORIZATION','INVALID_RESPONSE','INTERNAL') or _code is null
    then raise exception 'Unknown sync error code'; end if;
  if j.phase='snapshot' then perform public.bol_fail_import(_actor,_channel,j.import_run_id,_code); end if;
  state_next:=case when _code in ('RATE_LIMIT','UPSTREAM_UNAVAILABLE','NETWORK') and j.attempt<4 and _retry_after between 0 and 86400
    then 'retry_wait' else 'failed' end;
  delay_seconds:=greatest(15*power(4,j.attempt-1)::int,coalesce(_retry_after,0));
  update public.sync_jobs set state=state_next,lease_token=null,lease_until=null,error_code=_code,
    available_at=case when state_next='retry_wait' then now()+make_interval(secs=>delay_seconds) else now() end,
    updated_at=now(),updated_by=_actor,finished_at=case when state_next='failed' then now() else null end where id=j.id;
  return state_next;
end $$;

-- Empty confirmation applies to the exact waiting job only; a fresh fetch is mandatory.
create function public.sync_confirm_empty(_actor uuid,_channel uuid,_job uuid) returns void
language plpgsql security definer set search_path=public as $$
declare j public.sync_jobs;
begin
  j:=public.sync_lock_job(_actor,_channel,_job);
  if j.state<>'awaiting_confirmation' or j.phase<>'snapshot' then raise exception 'Job is not awaiting confirmation'; end if;
  perform public.bol_assert_connection(_actor,_channel,j.credential_version,j.retailer_id);
  update public.sync_jobs set state='queued',confirm_empty=true,attempt=0,available_at=now(),error_code=null,
    updated_at=now(),updated_by=_actor where id=j.id;
end $$;

create function public.sync_cancel(_actor uuid,_channel uuid,_job uuid) returns void
language plpgsql security definer set search_path=public as $$
declare j public.sync_jobs; ch public.sales_channels;
begin
  -- Cleanup is allowed even if an admin disconnected/deactivated the account.
  select * into ch from public.sales_channels where id=_channel and provider='bol' for update;
  if not found or not exists(select 1 from public.organization_members m
    where m.organization_id=ch.organization_id and m.user_id=_actor and m.role='admin') then
    raise exception 'Bol account not found or access denied'; end if;
  select * into j from public.sync_jobs where id=_job and channel_id=_channel and organization_id=ch.organization_id for update;
  if not found then raise exception 'Sync job not found or access denied'; end if;
  if j.state not in ('queued','running','retry_wait','awaiting_confirmation') then return; end if;
  if j.phase='snapshot' and j.import_run_id is not null then
    update public.sales_channels set bol_import_state='failed',last_sync_message='Sync cancelled'
      where id=_channel and bol_import_run_id=j.import_run_id and bol_import_state='running';
  end if;
  update public.sync_jobs set state='cancelled',lease_token=null,lease_until=null,finished_at=now(),updated_at=now(),
    updated_by=_actor,error_code=null where id=j.id;
end $$;

-- The catalog cursor and preview freshness rely on these server observations.
-- Keep local mapping, variant corrections and product associations editable as before.
create function public.guard_sync_observations() returns trigger language plpgsql set search_path=public as $$
begin
  if current_user in ('authenticated','anon') and old.raw is not null and (
    new.last_synced_at is distinct from old.last_synced_at or new.remote_modified_at is distinct from old.remote_modified_at
    or new.enriched_at is distinct from old.enriched_at or new.attrs_synced_at is distinct from old.attrs_synced_at
    or new.bol_product_id is distinct from old.bol_product_id or new.bol_enrichment_error is distinct from old.bol_enrichment_error
    or new.bol_colour is distinct from old.bol_colour or new.bol_pack is distinct from old.bol_pack
    or new.bol_contents is distinct from old.bol_contents
  ) then raise exception 'Sync observations are server managed'; end if;
  return new;
end $$;
create trigger guard_sync_observations before update on public.channel_listings for each row execute function public.guard_sync_observations();
revoke execute on function public.guard_sync_observations() from public,anon,authenticated;

-- One read-only reconciliation view; no outbox writes. Unknown/missing data blocks suggestions.
-- The same SQL target as plan_stock_sync (buffer/cap and Bol maximum), with a stricter BOM/evidence gate.
create view public.v_sync_preview with (security_invoker=true) as
with observed as (
  select l.id,l.organization_id,l.channel_id,l.external_offer_id,l.external_ean,p.sku as product_sku,
    l.fulfillment_method,l.mapping_status,l.bol_stock as observed_qty,
    l.raw->>'reference' as observed_reference, nullif(btrim(p.master_reference),'') as desired_reference,
    l.last_synced_at, ch.last_product_sync_at,
    case when not ch.active or ch.provider<>'bol' or ch.status<>'connected' or ch.is_demo then 'ACCOUNT_UNVERIFIED'
      when not l.active then 'INACTIVE'
      when l.fulfillment_method<>'FBR' or l.inventory_owner<>'INTERNAL' then 'FBB'
      when l.mapping_status<>'CONFIRMED' then 'UNCONFIRMED'
      when p.id is null or not p.active or p.is_demo or coalesce(pa.bom_line_count,0)=0 or pa.available_qty is null
        or exists(select 1 from public.bom_lines bl left join public.components c on c.id=bl.component_id and c.organization_id=l.organization_id
          where bl.product_id=p.id and (c.id is null or not c.active)) then 'NO_STOCK_MODEL'
      when l.external_offer_id is null or l.raw is null or l.last_synced_at is null or ch.bol_import_state<>'succeeded'
        or ch.last_product_sync_at is null or l.last_synced_at<>ch.last_product_sync_at or l.last_synced_at<now()-interval '24 hours' then 'STALE_SNAPSHOT'
      when l.bol_stock is null then 'UNKNOWN_REMOTE'
      else null end as blocked_reason,
    least(999,least(coalesce(ch.stock_cap,2147483647),greatest(0,pa.available_qty-ch.stock_buffer))) as candidate_qty
  from public.channel_listings l
  join public.sales_channels ch on ch.id=l.channel_id and ch.organization_id=l.organization_id
  left join public.products p on p.id=l.product_id and p.organization_id=l.organization_id
  left join public.v_product_availability pa on pa.id=p.id and pa.organization_id=l.organization_id
) select id,organization_id,channel_id,external_offer_id,external_ean,product_sku,fulfillment_method,mapping_status,
  observed_qty,observed_reference,case when blocked_reason is null then candidate_qty end as desired_qty,
  case when blocked_reason is null then desired_reference end as desired_reference,last_synced_at,last_product_sync_at,
  case when blocked_reason is not null then blocked_reason
    when desired_reference is null then 'MISSING_MASTER_REFERENCE'
    when observed_qty is distinct from candidate_qty or observed_reference is distinct from desired_reference then 'DRIFT'
    else 'MATCHED' end as reason
from observed;
revoke all on public.v_sync_preview from public,anon;
grant select on public.v_sync_preview to authenticated;

-- Explicit allow-list: no browser or anonymous execution of mutation RPCs.
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('sync_record_event','sync_lock_job','sync_assert_lease','sync_enqueue',
      'sync_claim','sync_commit_snapshot','sync_catalog_rows','sync_commit_catalog','sync_fail','sync_confirm_empty','sync_cancel')
  loop
    execute format('revoke execute on function %s from public,anon,authenticated',f);
    execute format('grant execute on function %s to service_role',f);
  end loop;
  revoke execute on function public.sync_record_event(),public.sync_lock_job(uuid,uuid,uuid),
    public.sync_assert_lease(uuid,uuid,uuid,uuid,text) from service_role;
end $$;
