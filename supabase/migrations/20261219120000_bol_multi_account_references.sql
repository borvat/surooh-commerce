-- Multi-account bol + SKU/reference identity on mother stock.
-- Account = sales channel, NOT warehouse (Drive evidence 2026-12-19).
-- Mother owns the base SKU/reference; every child (EAN/bundle/pack,
-- any bol account) COPIES it. EAN distinguishes the offer, SKU/reference
-- identifies the mother family. Stockitup SKU is dirty, never identity. Credentials referenced by NAME only.
-- NOT applied to any live DB here; bol writes stay disabled.

create table public.bol_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  credential_ref text not null, -- vault/env key NAME only, never a secret value
  priority integer not null default 0,
  margin_score numeric not null default 0,
  scarcity_mode text not null default 'fair' check (scarcity_mode in ('fair','margin')),
  scarcity_threshold integer not null default 0 check (scarcity_threshold >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

-- Per account x mother allocation: guaranteed reserve + account cap.
create table public.mother_account_policies (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  bol_account_id uuid not null references public.bol_accounts(id) on delete cascade,
  mother_id uuid not null references public.mother_products(id) on delete cascade,
  guaranteed_reserve integer not null default 0 check (guaranteed_reserve >= 0),
  account_cap integer check (account_cap is null or account_cap >= 0),
  primary key (bol_account_id, mother_id)
);

-- Reference aliases resolving to a mother. Duplicate value allowed only
-- scoped per account; unscoped duplicates across mothers = conflict.
create table public.mother_reference_aliases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  mother_id uuid not null references public.mother_products(id) on delete cascade,
  kind text not null check (kind in ('canonical_sku','supplier_ref','internal_barcode','old_sku','ean','copied_mother_ref')),
  value text not null,
  bol_account_id uuid references public.bol_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (organization_id, kind, value, bol_account_id)
);
create index mother_alias_value_idx on public.mother_reference_aliases (organization_id, lower(value));

-- Unmatched/ambiguous order identities: queued, never auto-bound.
create table public.mother_reference_review_queue (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  bol_account_id uuid references public.bol_accounts(id) on delete set null,
  account_reference text,
  ean text,
  external_order_ref text,
  reason text not null,
  state text not null default 'open' check (state in ('open','resolved','ignored')),
  created_at timestamptz not null default now()
);

alter table public.mother_products
  add column if not exists supplier_reference text,
  add column if not exists internal_barcode text;
alter table public.mother_child_offers
  add column if not exists bol_account_id uuid references public.bol_accounts(id) on delete restrict,
  add column if not exists account_reference text,
  add column if not exists lvb_stock integer check (lvb_stock is null or lvb_stock >= 0),
  add column if not exists reference_conflict boolean not null default false;
-- account_reference on a child is the COPIED mother reference (same for
-- all children of a mother, across accounts) — deliberately NOT unique.
create index if not exists mother_child_copied_ref_idx
  on public.mother_child_offers (organization_id, account_reference);
alter table public.mother_reservations
  add column if not exists seller_account text,
  add column if not exists account_reference text;
alter table public.mother_stock_ledger
  add column if not exists mother_id uuid references public.mother_products(id) on delete restrict,
  add column if not exists mother_sku text,
  add column if not exists seller_account text,
  add column if not exists account_reference text;
alter table public.mother_stock_push_outbox
  add column if not exists seller_account text,
  add column if not exists account_reference text,
  add column if not exists idempotency_key text,
  add column if not exists error text;
create unique index if not exists mother_push_idempotency_idx
  on public.mother_stock_push_outbox (idempotency_key) where idempotency_key is not null;

alter table public.bol_accounts enable row level security;
alter table public.mother_account_policies enable row level security;
alter table public.mother_reference_aliases enable row level security;
alter table public.mother_reference_review_queue enable row level security;

do $$
declare t text;
begin
  foreach t in array array['bol_accounts','mother_account_policies',
                           'mother_reference_aliases','mother_reference_review_queue'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_operate(organization_id)) with check (public.can_operate(organization_id))', t || '_write', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Account pool: mother available minus OTHER accounts' guaranteed
-- reserves, capped per account. Scarcity fair/margin applied in app
-- logic (src/lib/mother-stock.ts accountPool) and mirrored here for
-- push planning; keep both in sync when policy changes.
create or replace function public.mother_account_pool(
  _org uuid, _account uuid, _mother uuid)
returns integer language sql stable security definer set search_path = public as $$
  select greatest(0, least(
    coalesce((select account_cap from public.mother_account_policies
               where bol_account_id = _account and mother_id = _mother), 2147483647),
    public.mother_available(m) - coalesce((
      select sum(guaranteed_reserve) from public.mother_account_policies
       where mother_id = _mother and bol_account_id <> _account), 0)
  ))
  from public.mother_products m where m.id = _mother and m.organization_id = _org
$$;

-- Pricing + name/image rules (Sam, 2026-12-19):
-- mother base price; each child its OWN selling price (pack/bundle not
-- auto-multiplied); margin = child price - sum(mother base x pieces);
-- repricer floor derived from mother base. Mother name/image editable
-- (ours); child name/image pulled from bol as-is, read-only snapshot
-- with source + fetched-at, changes logged.
alter table public.mother_products
  add column if not exists base_price_cents integer check (base_price_cents is null or base_price_cents >= 0),
  add column if not exists image_url text;
alter table public.mother_child_offers
  add column if not exists price_cents integer check (price_cents is null or price_cents >= 0),
  add column if not exists bol_name text,
  add column if not exists bol_image_url text,
  add column if not exists bol_data_fetched_at timestamptz;
create table public.mother_bol_data_change_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  child_offer_id uuid not null references public.mother_child_offers(id) on delete cascade,
  field text not null check (field in ('name','image')),
  from_value text,
  to_value text,
  created_at timestamptz not null default now()
);
alter table public.mother_bol_data_change_log enable row level security;
create policy mother_bol_log_read on public.mother_bol_data_change_log
  for select to authenticated using (public.is_org_member(organization_id));
grant select on public.mother_bol_data_change_log to authenticated;
grant all on public.mother_bol_data_change_log to service_role;
