-- Warehouse study batch 2: order stages, bulk confirm, labels, packbon.
create table if not exists public.order_workflow (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  order_ref text not null,
  channel text not null default 'bol',
  store_name text,
  customer_name text,
  stage text not null default 'new'
    check (stage in ('new','confirmed','awaiting_shipment','shipped','delivered','cancelled','returned')),
  package_type text check (package_type in ('pakket','brievenbus')),
  label_source text check (label_source in ('bol','sendcloud','own')),
  label_url text,
  tracking_code text,
  tracking_state text check (tracking_state in ('in_transit','delivered','no_scan')),
  ship_by timestamptz,
  amount_cents integer not null default 0,
  profit_cents integer,
  confirmed_at timestamptz,
  shipped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, order_ref)
);
create index if not exists order_workflow_stage_idx
  on public.order_workflow(organization_id, stage, created_at desc);

create table if not exists public.order_workflow_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workflow_id uuid not null references public.order_workflow(id) on delete cascade,
  mother_id uuid references public.mother_products(id) on delete set null,
  product_name text not null,
  sku text,
  platform_code text,
  color text,
  size_label text,
  image_url text,
  warehouse_location text,
  order_qty integer not null check (order_qty > 0),
  pieces_per_offer integer not null default 1 check (pieces_per_offer > 0),
  -- Snapshot at sale time; worker sees final_pieces only.
  final_pieces integer generated always as (order_qty * pieces_per_offer) stored,
  amount_cents integer not null default 0,
  trader_id uuid references public.suppliers(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists order_workflow_lines_mother_idx
  on public.order_workflow_lines(organization_id, mother_id, created_at desc);

alter table public.order_workflow enable row level security;
alter table public.order_workflow_lines enable row level security;
drop policy if exists order_workflow_read on public.order_workflow;
create policy order_workflow_read on public.order_workflow for select to authenticated
  using (public.is_org_member(organization_id));
drop policy if exists order_workflow_write on public.order_workflow;
create policy order_workflow_write on public.order_workflow for all to authenticated
  using (public.can_operate(organization_id)) with check (public.can_operate(organization_id));
drop policy if exists order_workflow_lines_read on public.order_workflow_lines;
create policy order_workflow_lines_read on public.order_workflow_lines for select to authenticated
  using (public.is_org_member(organization_id));
drop policy if exists order_workflow_lines_write on public.order_workflow_lines;
create policy order_workflow_lines_write on public.order_workflow_lines for all to authenticated
  using (public.can_operate(organization_id)) with check (public.can_operate(organization_id));
grant select, insert, update, delete on public.order_workflow, public.order_workflow_lines to authenticated;
grant all on public.order_workflow, public.order_workflow_lines to service_role;
