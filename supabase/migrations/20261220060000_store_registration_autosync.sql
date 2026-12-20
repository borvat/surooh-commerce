-- Store registration (step 1) + automatic bol sync.
-- Sam 2026-12-20: store name/data/logo were missing as a first step, and
-- pulling products was manual-only. This adds typed store/company profile
-- columns, per-channel auto-sync settings/status, and a sync-run log.

-- ---------- organization (company) profile ----------
alter table public.organizations
  add column if not exists legal_name text,
  add column if not exists trade_name text,
  add column if not exists kvk_number text,
  add column if not exists vat_number text,
  add column if not exists eori_number text,
  add column if not exists address_line1 text,
  add column if not exists address_line2 text,
  add column if not exists postal_code text,
  add column if not exists city text,
  add column if not exists country text not null default 'NL',
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists website text,
  add column if not exists description text,
  add column if not exists logo_data text,
  add column if not exists iban text,
  add column if not exists bic text,
  add column if not exists bank_name text;

-- ---------- per-channel store profile + auto-sync ----------
alter table public.sales_channels
  add column if not exists store_name text,
  add column if not exists store_description text,
  add column if not exists logo_data text,
  add column if not exists legal_name text,
  add column if not exists trade_name text,
  add column if not exists kvk_number text,
  add column if not exists vat_number text,
  add column if not exists eori_number text,
  add column if not exists address_line1 text,
  add column if not exists address_line2 text,
  add column if not exists postal_code text,
  add column if not exists city text,
  add column if not exists country text,
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists website text,
  add column if not exists iban text,
  add column if not exists bic text,
  add column if not exists bank_name text,
  add column if not exists returns_address text,
  add column if not exists auto_sync_enabled boolean not null default true,
  add column if not exists sync_interval_minutes integer not null default 15
    check (sync_interval_minutes between 5 and 1440),
  add column if not exists last_auto_sync_at timestamptz,
  add column if not exists next_sync_at timestamptz,
  add column if not exists sync_status text not null default 'idle'
    check (sync_status in ('idle','running','success','error')),
  add column if not exists sync_error text,
  add column if not exists sync_failures integer not null default 0,
  add column if not exists sync_locked_until timestamptz;

-- Backfill typed store profile from the legacy company jsonb / retailer name.
update public.sales_channels set
  store_name = coalesce(store_name, nullif(company->>'trade_name',''), retailer_name, account_label, name),
  legal_name = coalesce(legal_name, nullif(company->>'legal_name','')),
  trade_name = coalesce(trade_name, nullif(company->>'trade_name','')),
  kvk_number = coalesce(kvk_number, nullif(company->>'kvk','')),
  vat_number = coalesce(vat_number, nullif(company->>'vat','')),
  eori_number = coalesce(eori_number, nullif(company->>'eori','')),
  address_line1 = coalesce(address_line1, nullif(company->>'street','')),
  postal_code = coalesce(postal_code, nullif(company->>'postal_code','')),
  city = coalesce(city, nullif(company->>'city','')),
  country = coalesce(country, nullif(company->>'country',''), 'NL'),
  contact_email = coalesce(contact_email, nullif(company->>'email','')),
  contact_phone = coalesce(contact_phone, nullif(company->>'phone','')),
  website = coalesce(website, nullif(company->>'website','')),
  iban = coalesce(iban, nullif(company->>'iban','')),
  bic = coalesce(bic, nullif(company->>'bic','')),
  bank_name = coalesce(bank_name, nullif(company->>'bank','')),
  logo_data = coalesce(logo_data, nullif(company->>'logo','')),
  next_sync_at = coalesce(next_sync_at, now())
where provider = 'bol';

-- ---------- sync run log ----------
create table if not exists public.channel_sync_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  channel_id uuid not null references public.sales_channels(id) on delete cascade,
  trigger text not null check (trigger in ('auto','manual','cron','connect')),
  status text not null default 'running' check (status in ('running','success','error')),
  offers_imported integer,
  orders_imported integer,
  message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists channel_sync_runs_channel_idx
  on public.channel_sync_runs(channel_id, started_at desc);
alter table public.channel_sync_runs enable row level security;
drop policy if exists channel_sync_runs_read on public.channel_sync_runs;
create policy channel_sync_runs_read on public.channel_sync_runs
  for select to authenticated using (public.is_org_member(organization_id));
grant select on public.channel_sync_runs to authenticated;
grant all on public.channel_sync_runs to service_role;

-- Background sync runs with the service role (no auth.uid()); it already
-- bypasses RLS, so org-role RPC gates must accept it explicitly.
create or replace function public.has_org_role(_org uuid, _roles public.app_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.role() = 'service_role', false) or exists (
    select 1 from public.organization_members
    where organization_id = _org and user_id = auth.uid()
      and (role = any(_roles) or (role = 'owner' and 'admin' = any(_roles)))
  )
$$;

-- ---------- store profile save (owner/admin) ----------
create or replace function public.set_store_profile(_channel_id uuid, _profile jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare _org uuid;
begin
  select organization_id into _org from public.sales_channels where id = _channel_id;
  if _org is null then raise exception 'Account not found'; end if;
  if not public.has_org_role(_org, array['owner','admin']::public.app_role[]) then
    raise exception 'غير مسموح — مالك الشركة فقط';
  end if;
  if length(coalesce(_profile->>'logo_data','')) > 400000 then
    raise exception 'الشعار كبير جداً';
  end if;
  update public.sales_channels set
    store_name = nullif(btrim(coalesce(_profile->>'store_name','')),''),
    store_description = nullif(btrim(coalesce(_profile->>'store_description','')),''),
    logo_data = nullif(_profile->>'logo_data',''),
    legal_name = nullif(btrim(coalesce(_profile->>'legal_name','')),''),
    trade_name = nullif(btrim(coalesce(_profile->>'trade_name','')),''),
    kvk_number = nullif(btrim(coalesce(_profile->>'kvk_number','')),''),
    vat_number = nullif(btrim(coalesce(_profile->>'vat_number','')),''),
    eori_number = nullif(btrim(coalesce(_profile->>'eori_number','')),''),
    address_line1 = nullif(btrim(coalesce(_profile->>'address_line1','')),''),
    address_line2 = nullif(btrim(coalesce(_profile->>'address_line2','')),''),
    postal_code = nullif(btrim(coalesce(_profile->>'postal_code','')),''),
    city = nullif(btrim(coalesce(_profile->>'city','')),''),
    country = coalesce(nullif(btrim(coalesce(_profile->>'country','')),''), 'NL'),
    contact_email = nullif(btrim(coalesce(_profile->>'contact_email','')),''),
    contact_phone = nullif(btrim(coalesce(_profile->>'contact_phone','')),''),
    website = nullif(btrim(coalesce(_profile->>'website','')),''),
    iban = nullif(btrim(coalesce(_profile->>'iban','')),''),
    bic = nullif(btrim(coalesce(_profile->>'bic','')),''),
    bank_name = nullif(btrim(coalesce(_profile->>'bank_name','')),''),
    returns_address = nullif(btrim(coalesce(_profile->>'returns_address','')),''),
    account_label = coalesce(nullif(btrim(coalesce(_profile->>'store_name','')),''), account_label),
    -- keep legacy company jsonb in step for older screens/invoices
    company = jsonb_build_object(
      'logo', nullif(_profile->>'logo_data',''),
      'legal_name', nullif(btrim(coalesce(_profile->>'legal_name','')),''),
      'trade_name', coalesce(nullif(btrim(coalesce(_profile->>'trade_name','')),''),
                             nullif(btrim(coalesce(_profile->>'store_name','')),'')),
      'kvk', nullif(btrim(coalesce(_profile->>'kvk_number','')),''),
      'vat', nullif(btrim(coalesce(_profile->>'vat_number','')),''),
      'eori', nullif(btrim(coalesce(_profile->>'eori_number','')),''),
      'street', nullif(btrim(coalesce(_profile->>'address_line1','')),''),
      'postal_code', nullif(btrim(coalesce(_profile->>'postal_code','')),''),
      'city', nullif(btrim(coalesce(_profile->>'city','')),''),
      'country', coalesce(nullif(btrim(coalesce(_profile->>'country','')),''), 'NL'),
      'email', nullif(btrim(coalesce(_profile->>'contact_email','')),''),
      'phone', nullif(btrim(coalesce(_profile->>'contact_phone','')),''),
      'website', nullif(btrim(coalesce(_profile->>'website','')),''),
      'iban', nullif(btrim(coalesce(_profile->>'iban','')),''),
      'bic', nullif(btrim(coalesce(_profile->>'bic','')),''),
      'bank', nullif(btrim(coalesce(_profile->>'bank_name','')),'')
    ),
    updated_at = now()
  where id = _channel_id;
end $$;
revoke execute on function public.set_store_profile(uuid, jsonb) from public, anon;
grant execute on function public.set_store_profile(uuid, jsonb) to authenticated;

create or replace function public.set_org_profile(_org_id uuid, _profile jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_org_role(_org_id, array['owner','admin']::public.app_role[]) then
    raise exception 'غير مسموح — مالك الشركة فقط';
  end if;
  if length(coalesce(_profile->>'logo_data','')) > 400000 then
    raise exception 'الشعار كبير جداً';
  end if;
  update public.organizations set
    name = coalesce(nullif(btrim(coalesce(_profile->>'name','')),''), name),
    legal_name = nullif(btrim(coalesce(_profile->>'legal_name','')),''),
    trade_name = nullif(btrim(coalesce(_profile->>'trade_name','')),''),
    kvk_number = nullif(btrim(coalesce(_profile->>'kvk_number','')),''),
    vat_number = nullif(btrim(coalesce(_profile->>'vat_number','')),''),
    eori_number = nullif(btrim(coalesce(_profile->>'eori_number','')),''),
    address_line1 = nullif(btrim(coalesce(_profile->>'address_line1','')),''),
    address_line2 = nullif(btrim(coalesce(_profile->>'address_line2','')),''),
    postal_code = nullif(btrim(coalesce(_profile->>'postal_code','')),''),
    city = nullif(btrim(coalesce(_profile->>'city','')),''),
    country = coalesce(nullif(btrim(coalesce(_profile->>'country','')),''), 'NL'),
    contact_email = nullif(btrim(coalesce(_profile->>'contact_email','')),''),
    contact_phone = nullif(btrim(coalesce(_profile->>'contact_phone','')),''),
    website = nullif(btrim(coalesce(_profile->>'website','')),''),
    description = nullif(btrim(coalesce(_profile->>'description','')),''),
    logo_data = nullif(_profile->>'logo_data',''),
    iban = nullif(btrim(coalesce(_profile->>'iban','')),''),
    bic = nullif(btrim(coalesce(_profile->>'bic','')),''),
    bank_name = nullif(btrim(coalesce(_profile->>'bank_name','')),''),
    updated_at = now()
  where id = _org_id;
end $$;
revoke execute on function public.set_org_profile(uuid, jsonb) from public, anon;
grant execute on function public.set_org_profile(uuid, jsonb) to authenticated;

-- Auto-sync settings (owner/admin): enable + interval, reschedule immediately.
create or replace function public.set_channel_auto_sync(
  _channel_id uuid, _enabled boolean, _interval_minutes integer)
returns void language plpgsql security definer set search_path = public as $$
declare _org uuid;
begin
  select organization_id into _org from public.sales_channels where id = _channel_id;
  if _org is null then raise exception 'Account not found'; end if;
  if not public.has_org_role(_org, array['owner','admin']::public.app_role[]) then
    raise exception 'غير مسموح — مالك الشركة فقط';
  end if;
  update public.sales_channels set
    auto_sync_enabled = _enabled,
    sync_interval_minutes = greatest(5, least(1440, coalesce(_interval_minutes, 15))),
    next_sync_at = case when _enabled then now() else next_sync_at end,
    sync_failures = 0,
    updated_at = now()
  where id = _channel_id;
end $$;
revoke execute on function public.set_channel_auto_sync(uuid, boolean, integer) from public, anon;
grant execute on function public.set_channel_auto_sync(uuid, boolean, integer) to authenticated;
