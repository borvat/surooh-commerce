-- Only the sync service can claim a lease. An expired worker may not
-- complete a newer run or advance its source timestamps.
alter table public.sales_channels
  add column if not exists sync_run_id uuid,
  add column if not exists sync_sources jsonb not null default '{}'::jsonb;
alter table public.sales_channels drop constraint if exists sales_channels_sync_status_check;
alter table public.sales_channels add constraint sales_channels_sync_status_check
 check (sync_status in ('idle','running','success','partial','error'));
alter table public.channel_sync_runs drop constraint if exists channel_sync_runs_status_check;
alter table public.channel_sync_runs add constraint channel_sync_runs_status_check
 check (status in ('running','success','partial','error'));

create or replace function public.claim_channel_sync(_channel_id uuid, _trigger text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c public.sales_channels; run uuid; ts timestamptz:=clock_timestamp();
begin
  if _trigger not in ('manual','connect','auto','cron') then raise exception 'Unknown trigger'; end if;
  select * into c from public.sales_channels where id=_channel_id and provider='bol' and not is_demo for update;
  if not found or (c.sync_status='running' and c.sync_locked_until > ts) then return null; end if;
  if _trigger in ('auto','cron') and (not c.auto_sync_enabled or c.status <> 'connected' or c.next_sync_at>ts) then return null; end if;
  update public.channel_sync_runs set finished_at=ts,status='error',message='انتهت مهلة المزامنة'
    where channel_id=c.id and status='running';
  insert into public.channel_sync_runs(organization_id,channel_id,trigger,started_at)
    values(c.organization_id,c.id,_trigger,ts) returning id into run;
  update public.sales_channels set sync_run_id=run,sync_status='running',sync_locked_until=ts+interval '10 minutes' where id=c.id;
  return run;
end $$;

create or replace function public.finish_channel_sync(_channel_id uuid,_run_id uuid,_result jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare c public.sales_channels; r public.channel_sync_runs; ts timestamptz:=clock_timestamp();
  state text:=_result->>'state'; note text:=left(_result->>'message',500); successes jsonb:='{}'; src text;
begin
  select * into c from public.sales_channels where id=_channel_id and sync_run_id=_run_id for update;
  if not found then raise exception 'Lost sync lease'; end if;
  if state not in ('success','partial','error') then raise exception 'Unknown sync outcome'; end if;
  select * into strict r from public.channel_sync_runs where id=_run_id and channel_id=c.id and status='running';
  for src in select jsonb_array_elements_text(_result->'successful') loop
    successes:=successes||jsonb_build_object(src,ts);
  end loop;
  update public.channel_sync_runs set
    status=state,message=note,finished_at=ts,orders_imported=(_result->>'orders')::int,offers_imported=(_result->>'offers')::int
    where id=r.id;
  -- The scheduler wakes once per clock minute. Adding 60s to a
  -- 15s job's completion otherwise costs an entire additional tick.
  update public.sales_channels set
    sync_status=state,sync_error=note,sync_locked_until=null,sync_run_id=null,
    sync_sources=c.sync_sources||successes,
    sync_failures=case when state='error' then c.sync_failures+1 else 0 end,
    last_auto_sync_at=case when state='success' then ts else c.last_auto_sync_at end,
    last_sync_at=case when state='success' then ts else c.last_sync_at end,
    last_order_sync_at=case when successes ? 'orders' then ts else c.last_order_sync_at end,
    last_product_sync_at=case when successes ? 'offers' then ts else c.last_product_sync_at end,
    last_sync_message=note,
    next_sync_at=case when state='error' then ts + make_interval(mins=>least(120,5*(2^least(c.sync_failures,5))::int))
      else date_trunc('minute',r.started_at) + make_interval(mins=>c.sync_interval_minutes) end
    where id=c.id;
end $$;

revoke all on function public.claim_channel_sync(uuid,text), public.finish_channel_sync(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.claim_channel_sync(uuid,text), public.finish_channel_sync(uuid,uuid,jsonb) to service_role;

create or replace function public.set_channel_auto_sync(_channel_id uuid,_enabled boolean,_interval_minutes integer)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.sales_channels set auto_sync_enabled=_enabled,
    sync_interval_minutes=greatest(1,least(1440,coalesce(_interval_minutes,1))),
    next_sync_at=case when _enabled then now() else next_sync_at end,sync_failures=0,updated_at=now()
    where id=_channel_id and public.has_org_role(organization_id,array['owner','admin']::public.app_role[]);
  if not found then raise exception 'غير مسموح'; end if;
end $$;
