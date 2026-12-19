-- Platform completion: distribution, forecast, invoices, margin,
-- waves, email/service, audit, integrations, webhooks.
-- New tables only, no seed, RLS org-scoped. NOT applied live.
-- All external connections simulated; bol writes stay disabled.

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  mother_id uuid not null references public.mother_products(id) on delete cascade,
  from_location text not null,
  to_location text not null,
  pieces integer not null check (pieces > 0),
  state text not null default 'planned' check (state in ('planned','in_transit','received','cancelled')),
  eta_days integer not null default 2 check (eta_days >= 0),
  created_at timestamptz not null default now()
);
create table public.supplier_scorecards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier text not null,
  orders integer not null default 0,
  on_time_pct integer not null default 0,
  defect_pct numeric not null default 0,
  total_score integer not null default 0,
  created_at timestamptz not null default now(),
  unique (organization_id, supplier)
);
create table public.vat_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number text not null,
  seller_account text not null,
  country text not null,
  oss boolean not null default false,
  net_cents integer not null,
  vat_cents integer not null,
  gross_cents integer not null,
  created_at timestamptz not null default now(),
  unique (organization_id, number)
);
create table public.pick_waves (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  wave integer not null,
  carrier text not null,
  order_refs text[] not null default '{}',
  state text not null default 'planned' check (state in ('planned','picking','packed','shipped_simulated')),
  created_at timestamptz not null default now()
);
create table public.service_tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  seller_account text not null,
  bol_order_id text not null,
  subject text not null,
  state text not null default 'open' check (state in ('open','answered','closed')),
  sla_hours integer not null default 24,
  created_at timestamptz not null default now()
);
create table public.org_audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor text not null,
  role text not null check (role in ('owner','ops','warehouse','purchasing','accounting','readonly')),
  action text not null,
  detail text not null,
  created_at timestamptz not null default now()
);
create table public.webhook_outbox (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_type text not null,
  payload jsonb not null default '{}',
  simulated boolean not null default true check (simulated),
  delivered boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.integrations_registry (
  id text primary key,
  kind text not null,
  state text not null,
  live_write boolean not null default false check (not live_write)
);
insert into public.integrations_registry (id, kind, state) values
  ('bol','marketplace','read_only_connected'),
  ('sendcloud','shipping','simulated'),
  ('exact','accounting','export_file'),
  ('eboekhouden','accounting','export_file'),
  ('moneybird','accounting','export_file')
on conflict (id) do nothing;

alter table public.stock_transfers enable row level security;
alter table public.supplier_scorecards enable row level security;
alter table public.vat_invoices enable row level security;
alter table public.pick_waves enable row level security;
alter table public.service_tickets enable row level security;
alter table public.org_audit_log enable row level security;
alter table public.webhook_outbox enable row level security;
alter table public.integrations_registry enable row level security;

create policy stock_transfers_read on public.stock_transfers for select to authenticated using (public.is_org_member(organization_id));
create policy supplier_scorecards_read on public.supplier_scorecards for select to authenticated using (public.is_org_member(organization_id));
create policy vat_invoices_read on public.vat_invoices for select to authenticated using (public.is_org_member(organization_id));
create policy pick_waves_read on public.pick_waves for select to authenticated using (public.is_org_member(organization_id));
create policy service_tickets_read on public.service_tickets for select to authenticated using (public.is_org_member(organization_id));
create policy org_audit_log_read on public.org_audit_log for select to authenticated using (public.is_org_member(organization_id));
create policy webhook_outbox_read on public.webhook_outbox for select to authenticated using (public.is_org_member(organization_id));
create policy integrations_registry_read on public.integrations_registry for select to authenticated using (true);

grant select on public.stock_transfers, public.supplier_scorecards, public.vat_invoices,
  public.pick_waves, public.service_tickets, public.org_audit_log, public.webhook_outbox,
  public.integrations_registry to authenticated;
grant all on public.stock_transfers, public.supplier_scorecards, public.vat_invoices,
  public.pick_waves, public.service_tickets, public.org_audit_log, public.webhook_outbox,
  public.integrations_registry to service_role;
