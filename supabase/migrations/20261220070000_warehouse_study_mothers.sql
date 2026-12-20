-- Warehouse study batch 1: mothers / children / variants / composite.
-- Mother = identity + base quantity. Composite keeps name+codes only.
create sequence if not exists public.mother_platform_code_seq;

alter table public.mother_products
  add column if not exists platform_code text,
  add column if not exists kind text not null default 'standard'
    check (kind in ('standard','composite')),
  add column if not exists status text not null default 'active'
    check (status in ('active','paused','retired')),
  add column if not exists image_url text,
  add column if not exists base_price_cents integer check (base_price_cents is null or base_price_cents >= 0),
  add column if not exists purchase_price_cents integer check (purchase_price_cents is null or purchase_price_cents >= 0),
  add column if not exists shipping_cents integer check (shipping_cents is null or shipping_cents >= 0),
  add column if not exists commission_cents integer check (commission_cents is null or commission_cents >= 0),
  add column if not exists margin_target_bps integer not null default 2000,
  add column if not exists reorder_point integer not null default 0 check (reorder_point >= 0),
  add column if not exists warehouse_location text,
  add column if not exists color text,
  add column if not exists size_label text,
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null,
  add column if not exists origin_mother_id uuid references public.mother_products(id) on delete set null,
  add column if not exists retired_at timestamptz;

update public.mother_products
set platform_code = 'SRH-' || lpad(nextval('public.mother_platform_code_seq')::text, 6, '0')
where platform_code is null;

create unique index if not exists mother_products_platform_code_uniq
  on public.mother_products(platform_code) where platform_code is not null;
create index if not exists mother_products_org_status_idx
  on public.mother_products(organization_id, status, kind);

create or replace function public.assign_mother_platform_code()
returns trigger language plpgsql as $$
begin
  if new.platform_code is null then
    new.platform_code := 'SRH-' || lpad(nextval('public.mother_platform_code_seq')::text, 6, '0');
  end if;
  if new.kind = 'composite' then
    -- Composite mother: name + codes only, no own stock/prices.
    new.on_hand := 0; new.reserved := 0;
    new.base_price_cents := null; new.purchase_price_cents := null;
  end if;
  return new;
end $$;
drop trigger if exists mother_platform_code_trg on public.mother_products;
create trigger mother_platform_code_trg before insert or update on public.mother_products
  for each row execute function public.assign_mother_platform_code();

alter table public.mother_child_offers
  add column if not exists mother_id uuid references public.mother_products(id) on delete set null,
  add column if not exists pieces_from_mother integer not null default 1 check (pieces_from_mother > 0),
  add column if not exists child_sku text,
  add column if not exists bol_name text,
  add column if not exists bol_image_url text,
  add column if not exists price_cents integer check (price_cents is null or price_cents >= 0),
  add column if not exists store_name text;

-- Backfill child mother from single-component recipes where unambiguous.
update public.mother_child_offers co set mother_id = rl.mother_id,
  pieces_from_mother = rl.qty_per_unit
from public.mother_recipe_lines rl
where rl.child_offer_id = co.id and co.mother_id is null
  and (select count(*) from public.mother_recipe_lines x where x.child_offer_id = co.id) = 1;

create table if not exists public.mother_composite_lines (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  composite_mother_id uuid not null references public.mother_products(id) on delete cascade,
  component_mother_id uuid not null references public.mother_products(id) on delete restrict,
  qty_per_unit integer not null check (qty_per_unit > 0),
  created_at timestamptz not null default now(),
  primary key (composite_mother_id, component_mother_id),
  check (composite_mother_id <> component_mother_id)
);
create index if not exists mother_composite_component_idx
  on public.mother_composite_lines(component_mother_id);

create table if not exists public.mother_activity (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  mother_id uuid references public.mother_products(id) on delete set null,
  child_offer_id uuid references public.mother_child_offers(id) on delete set null,
  event text not null,
  detail text not null default '',
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists mother_activity_idx
  on public.mother_activity(organization_id, mother_id, created_at desc);

alter table public.mother_composite_lines enable row level security;
alter table public.mother_activity enable row level security;
drop policy if exists mother_composite_read on public.mother_composite_lines;
create policy mother_composite_read on public.mother_composite_lines for select to authenticated
  using (public.is_org_member(organization_id));
drop policy if exists mother_composite_write on public.mother_composite_lines;
create policy mother_composite_write on public.mother_composite_lines for all to authenticated
  using (public.can_operate(organization_id)) with check (public.can_operate(organization_id));
drop policy if exists mother_activity_read on public.mother_activity;
create policy mother_activity_read on public.mother_activity for select to authenticated
  using (public.is_org_member(organization_id));
drop policy if exists mother_activity_write on public.mother_activity;
create policy mother_activity_write on public.mother_activity for insert to authenticated
  with check (public.can_operate(organization_id));
grant select, insert, update, delete on public.mother_composite_lines to authenticated;
grant select, insert on public.mother_activity to authenticated;
grant all on public.mother_composite_lines, public.mother_activity to service_role;
grant usage, select on sequence public.mother_platform_code_seq to authenticated, service_role;
