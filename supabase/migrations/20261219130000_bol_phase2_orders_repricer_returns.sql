-- Phase 2 (bol only, writes disabled): order import binding, repricer
-- dry-run decisions, returns portal, fair scarcity allocations.
-- Sam adopted FAIR scarcity distribution 2026-12-19 (guarantees first,
-- remainder rotates; margin priority is NOT the default).
-- New tables only, no seed, RLS org-scoped. NOT applied to any live DB.

create table public.bol_order_imports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  seller_account text not null,
  bol_order_id text not null,
  ean text,
  mother_reference text,
  quantity integer not null check (quantity > 0),
  status text not null check (status in ('reserved','duplicate','review','conflict','insufficient','cancelled','shipped','returned_restocked')),
  reason text,
  created_at timestamptz not null default now(),
  unique (organization_id, seller_account, bol_order_id, ean)
);

create table public.repricer_decisions (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  child_offer_id uuid references public.mother_child_offers(id) on delete cascade,
  seller_account text not null,
  ean text not null,
  current_cents integer,
  floor_cents integer,
  proposed_cents integer,
  action text not null check (action in ('hold','lower_to_win','raise','blocked_below_floor','unknown_inputs')),
  reason text not null,
  dry_run boolean not null default true check (dry_run),
  created_at timestamptz not null default now()
);

create table public.return_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  seller_account text not null,
  bol_order_id text not null,
  ean text not null,
  units integer not null check (units > 0),
  reason text,
  state text not null default 'requested'
    check (state in ('requested','label_issued','received','inspected','closed')),
  label_tracking text,
  label_simulated boolean not null default true check (label_simulated),
  disposition text check (disposition in ('restock','repair','dispose')),
  refund_state text not null default 'pending'
    check (refund_state in ('pending','approved','paid_simulated','rejected')),
  mother_restocked boolean not null default false,
  -- Mother restock only on restock disposition.
  check (not mother_restocked or disposition = 'restock'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.scarcity_allocations (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  mother_id uuid not null references public.mother_products(id) on delete cascade,
  seller_account text not null,
  cycle integer not null,
  allocated_pieces integer not null check (allocated_pieces >= 0),
  guaranteed_reserve integer not null default 0 check (guaranteed_reserve >= 0),
  policy text not null default 'fair' check (policy = 'fair'),
  created_at timestamptz not null default now(),
  unique (organization_id, mother_id, seller_account, cycle)
);

alter table public.bol_order_imports enable row level security;
alter table public.repricer_decisions enable row level security;
alter table public.return_cases enable row level security;
alter table public.scarcity_allocations enable row level security;

create policy bol_order_imports_read on public.bol_order_imports
  for select to authenticated using (public.is_org_member(organization_id));
create policy repricer_decisions_read on public.repricer_decisions
  for select to authenticated using (public.is_org_member(organization_id));
create policy return_cases_read on public.return_cases
  for select to authenticated using (public.is_org_member(organization_id));
create policy scarcity_allocations_read on public.scarcity_allocations
  for select to authenticated using (public.is_org_member(organization_id));

grant select on public.bol_order_imports, public.repricer_decisions,
  public.return_cases, public.scarcity_allocations to authenticated;
grant all on public.bol_order_imports, public.repricer_decisions,
  public.return_cases, public.scarcity_allocations to service_role;
