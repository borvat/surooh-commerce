-- BORVAT Warehouse Phase 1 (Stockitup-equivalent MVP core)
-- New tables only. No seed/demo data. RLS on every table, org-scoped.
-- NOT applied to any live database by this change; review + backup first.

-- Roles: extend app_role (existing admin/warehouse/viewer keep working).
-- owner=admin-equivalent, ops, purchasing, accounting, readonly.
alter type public.app_role add value if not exists 'owner';
alter type public.app_role add value if not exists 'ops';
alter type public.app_role add value if not exists 'purchasing';
alter type public.app_role add value if not exists 'accounting';
alter type public.app_role add value if not exists 'readonly';

create type public.location_kind as enum ('zone','aisle','rack','shelf','bin','quarantine','receiving','packing');
create type public.po_status as enum ('draft','sent','partially_received','received','cancelled');
create type public.pick_status as enum ('open','picking','picked','packing','packed','cancelled');
create type public.shipment_status as enum ('draft','label_created','handed_over','in_transit','delivered','exception','cancelled');
create type public.return_status as enum ('announced','received','inspecting','dispositioned','refunded','closed');
create type public.return_disposition as enum ('restock','repair','dispose','return_to_supplier');
create type public.carrier_code as enum ('postnl','dhl','dpd','bpost','other');

-- Helper: write-role check reusing existing has_org_role/is_org_member.
create or replace function public.can_operate(_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_role(_org, array['owner','admin','ops','warehouse']::public.app_role[]);
$$;
create or replace function public.can_purchase(_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_role(_org, array['owner','admin','ops','purchasing']::public.app_role[]);
$$;

-- ============ WAREHOUSE LOCATIONS ============
create table public.warehouse_locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  parent_id uuid references public.warehouse_locations(id) on delete restrict,
  kind public.location_kind not null default 'bin',
  code text not null,
  name text,
  barcode text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (warehouse_id, code)
);
create index warehouse_locations_org_idx on public.warehouse_locations(organization_id, warehouse_id);

create table public.location_stock (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  component_id uuid not null references public.components(id) on delete restrict,
  quantity integer not null default 0 check (quantity >= 0),
  reserved integer not null default 0 check (reserved >= 0 and reserved <= quantity),
  updated_at timestamptz not null default now(),
  unique (location_id, component_id)
);
create index location_stock_component_idx on public.location_stock(organization_id, component_id);

-- Movements as deltas (append-only ledger per location).
create table public.location_movements (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  component_id uuid not null references public.components(id) on delete restrict,
  delta integer not null check (delta <> 0),
  quantity_after integer not null check (quantity_after >= 0),
  reason text not null check (reason in ('receipt','pick','pack','count','transfer_in','transfer_out','return_restock','adjustment','damage')),
  reference_type text,
  reference_id uuid,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index location_movements_idx on public.location_movements(organization_id, component_id, created_at desc);

create table public.cycle_counts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  component_id uuid not null references public.components(id) on delete restrict,
  expected_qty integer not null,
  counted_qty integer not null check (counted_qty >= 0),
  variance integer generated always as (counted_qty - expected_qty) stored,
  counted_by uuid,
  created_at timestamptz not null default now()
);

-- Atomic delta application with row lock; rejects negative stock.
create or replace function public.apply_location_delta(
  _location uuid, _component uuid, _delta integer, _reason text,
  _ref_type text default null, _ref_id uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare _org uuid; _after integer;
begin
  select organization_id into _org from public.warehouse_locations where id = _location;
  if _org is null then raise exception 'Location not found'; end if;
  if not public.can_operate(_org) then raise exception 'Not allowed'; end if;
  insert into public.location_stock(organization_id, location_id, component_id, quantity)
  values (_org, _location, _component, 0)
  on conflict (location_id, component_id) do nothing;
  update public.location_stock
     set quantity = quantity + _delta, updated_at = now()
   where location_id = _location and component_id = _component
     and quantity + _delta >= reserved
  returning quantity into _after;
  if _after is null then raise exception 'Insufficient stock at location'; end if;
  insert into public.location_movements(organization_id, location_id, component_id, delta, quantity_after, reason, reference_type, reference_id, created_by)
  values (_org, _location, _component, _delta, _after, _reason, _ref_type, _ref_id, auth.uid());
  return _after;
end $$;

-- ============ SUPPLIERS / PURCHASE ORDERS / RECEIVING ============
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  email text,
  country text,
  lead_time_days integer check (lead_time_days is null or lead_time_days >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status public.po_status not null default 'draft',
  reference text,
  expected_at date,
  currency text not null default 'EUR',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index purchase_orders_org_idx on public.purchase_orders(organization_id, status, created_at desc);

create table public.purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  component_id uuid not null references public.components(id) on delete restrict,
  quantity_ordered integer not null check (quantity_ordered > 0),
  quantity_received integer not null default 0 check (quantity_received >= 0),
  unit_cost_cents integer check (unit_cost_cents is null or unit_cost_cents >= 0),
  unique (purchase_order_id, component_id)
);

create table public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  location_id uuid not null references public.warehouse_locations(id) on delete restrict,
  received_by uuid,
  created_at timestamptz not null default now()
);

create table public.goods_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  goods_receipt_id uuid not null references public.goods_receipts(id) on delete cascade,
  purchase_order_line_id uuid not null references public.purchase_order_lines(id) on delete restrict,
  quantity integer not null check (quantity > 0)
);

-- Partial receipt: updates PO line + PO status + location stock atomically.
create or replace function public.receive_goods(
  _po uuid, _location uuid, _lines jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare _org uuid; _receipt uuid; _line jsonb; _pol record; _open integer;
begin
  select organization_id into _org from public.purchase_orders where id = _po;
  if _org is null then raise exception 'Purchase order not found'; end if;
  if not public.can_operate(_org) and not public.can_purchase(_org) then
    raise exception 'Not allowed';
  end if;
  insert into public.goods_receipts(organization_id, purchase_order_id, location_id, received_by)
  values (_org, _po, _location, auth.uid()) returning id into _receipt;
  for _line in select * from jsonb_array_elements(_lines) loop
    select * into _pol from public.purchase_order_lines
     where id = (_line->>'po_line_id')::uuid and purchase_order_id = _po for update;
    if _pol.id is null then raise exception 'PO line not found'; end if;
    if (_line->>'quantity')::integer <= 0 then raise exception 'Quantity must be positive'; end if;
    if _pol.quantity_received + (_line->>'quantity')::integer > _pol.quantity_ordered then
      raise exception 'Over-receipt not allowed';
    end if;
    update public.purchase_order_lines
       set quantity_received = quantity_received + (_line->>'quantity')::integer
     where id = _pol.id;
    insert into public.goods_receipt_lines(organization_id, goods_receipt_id, purchase_order_line_id, quantity)
    values (_org, _receipt, _pol.id, (_line->>'quantity')::integer);
    perform public.apply_location_delta(_location, _pol.component_id,
      (_line->>'quantity')::integer, 'receipt', 'goods_receipt', _receipt);
  end loop;
  select count(*) into _open from public.purchase_order_lines
   where purchase_order_id = _po and quantity_received < quantity_ordered;
  update public.purchase_orders
     set status = case when _open = 0 then 'received'::public.po_status
                       else 'partially_received'::public.po_status end,
         updated_at = now()
   where id = _po;
  return _receipt;
end $$;

-- ============ ORDER AUTOMATION RULES ============
create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  priority integer not null default 100,
  active boolean not null default true,
  -- condition: {channel_id?, country?, min_lines?, max_weight_grams?}
  condition jsonb not null default '{}'::jsonb,
  -- action: {carrier?, service?, warehouse_id?, split?: boolean, queue_priority?}
  action jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index automation_rules_org_idx on public.automation_rules(organization_id, active, priority);

alter table public.orders
  add column if not exists queue_priority integer not null default 100,
  add column if not exists ship_country text,
  add column if not exists assigned_carrier public.carrier_code;

-- ============ PICK / PACK ============
create table public.pick_lists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status public.pick_status not null default 'open',
  assigned_to uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.pick_list_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  pick_list_id uuid not null references public.pick_lists(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  location_id uuid references public.warehouse_locations(id) on delete restrict,
  component_id uuid not null references public.components(id) on delete restrict,
  quantity_required integer not null check (quantity_required > 0),
  quantity_picked integer not null default 0 check (quantity_picked >= 0),
  quantity_packed integer not null default 0 check (quantity_packed >= 0),
  scan_verified_at timestamptz,
  check (quantity_picked <= quantity_required),
  check (quantity_packed <= quantity_picked)
);
create index pick_list_lines_idx on public.pick_list_lines(organization_id, pick_list_id);

-- ============ SHIPMENTS (Sendcloud-shaped, fake adapter first) ============
create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete restrict,
  carrier public.carrier_code not null default 'postnl',
  service text,
  status public.shipment_status not null default 'draft',
  -- provider: 'fake' until a real Sendcloud account is approved by Sam.
  provider text not null default 'fake' check (provider in ('fake','sendcloud')),
  provider_ref text,
  tracking_code text,
  label_url text,
  weight_grams integer check (weight_grams is null or weight_grams > 0),
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, idempotency_key)
);
create index shipments_order_idx on public.shipments(organization_id, order_id);

-- ============ RETURNS ============
create table public.returns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  status public.return_status not null default 'announced',
  reason text,
  refund_cents integer check (refund_cents is null or refund_cents >= 0),
  refund_state text not null default 'none' check (refund_state in ('none','pending','approved','paid','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index returns_org_idx on public.returns(organization_id, status, created_at desc);

create table public.return_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  return_id uuid not null references public.returns(id) on delete cascade,
  component_id uuid not null references public.components(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  condition text check (condition is null or condition in ('new','opened','used','damaged')),
  disposition public.return_disposition,
  restock_location_id uuid references public.warehouse_locations(id) on delete restrict
);

-- ============ MARGIN (basic, honest about missing costs) ============
create table public.product_costs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  component_id uuid not null references public.components(id) on delete restrict,
  unit_cost_cents integer not null check (unit_cost_cents >= 0),
  source text not null default 'manual',
  valid_from date not null default current_date,
  created_at timestamptz not null default now()
);
create index product_costs_idx on public.product_costs(organization_id, component_id, valid_from desc);

-- Min-stock purchasing suggestions: components below safety stock.
create or replace view public.v_reorder_suggestions
with (security_invoker = true) as
select c.organization_id, c.id as component_id, c.sku, c.name,
       c.safety_stock, c.low_stock_threshold,
       coalesce(sum(ls.quantity - ls.reserved), 0)::integer as available,
       greatest(c.safety_stock - coalesce(sum(ls.quantity - ls.reserved), 0), 0)::integer as suggested_qty
from public.components c
left join public.location_stock ls on ls.component_id = c.id
where c.active and c.archived_at is null
group by c.organization_id, c.id, c.sku, c.name, c.safety_stock, c.low_stock_threshold
having coalesce(sum(ls.quantity - ls.reserved), 0) < c.safety_stock;

-- ============ RLS: members read, operators write, purchasing for PO/suppliers ============
do $$
declare t text;
begin
  foreach t in array array[
    'warehouse_locations','location_stock','location_movements','cycle_counts',
    'suppliers','purchase_orders','purchase_order_lines','goods_receipts',
    'goods_receipt_lines','automation_rules','pick_lists','pick_list_lines',
    'shipments','returns','return_lines','product_costs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))',
      t || '_read', t);
  end loop;
end $$;

-- Operator-write tables
do $$
declare t text;
begin
  foreach t in array array[
    'warehouse_locations','location_stock','cycle_counts','automation_rules',
    'pick_lists','pick_list_lines','shipments','returns','return_lines']
  loop
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.can_operate(organization_id))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.can_operate(organization_id)) with check (public.can_operate(organization_id))',
      t || '_update', t);
  end loop;
end $$;

-- Purchasing-write tables
do $$
declare t text;
begin
  foreach t in array array['suppliers','purchase_orders','purchase_order_lines','product_costs']
  loop
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.can_purchase(organization_id))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.can_purchase(organization_id)) with check (public.can_purchase(organization_id))',
      t || '_update', t);
  end loop;
end $$;

-- Ledger/receipts: insert only via security-definer functions; no direct writes.
revoke insert, update on public.location_movements from authenticated;
revoke insert, update on public.goods_receipts from authenticated;
revoke insert, update on public.goods_receipt_lines from authenticated;
grant execute on function public.apply_location_delta(uuid, uuid, integer, text, text, uuid) to authenticated;
grant execute on function public.receive_goods(uuid, uuid, jsonb) to authenticated;
grant select on public.v_reorder_suggestions to authenticated;
