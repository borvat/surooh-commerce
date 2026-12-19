-- BORVAT marketplace + Surooh store as sales channels beside bol.
-- Simulated adapters only, no live connection/publish. Mother owns
-- SKU/reference + quantity; children copy reference, own price,
-- name/image read-only mirror. New tables, no seed, RLS org-scoped.
-- NOT applied to any live DB.

create table public.sales_channel_children (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  channel text not null check (channel in ('bol','borvat','surooh_store')),
  store_slug text,
  seller_account text not null,
  ean text not null,
  mother_reference text not null,
  recipe jsonb not null,
  price_cents integer,
  listing_name text,
  listing_image_url text,
  category text,
  reel_ref text,
  fulfilment_path text check (fulfilment_path in ('borvat_warehouse','borvat_arranged','seller_own','own_carrier','lvb')),
  created_at timestamptz not null default now(),
  unique (organization_id, channel, seller_account, ean)
);

create table public.channel_sync_outbox (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  channel text not null check (channel in ('bol','borvat','surooh_store')),
  direction text not null check (direction in ('platform_to_channel','channel_to_platform')),
  idempotency_key text not null,
  payload jsonb not null,
  simulated boolean not null default true check (simulated),
  created_at timestamptz not null default now(),
  unique (organization_id, idempotency_key)
);

alter table public.sales_channel_children enable row level security;
alter table public.channel_sync_outbox enable row level security;
create policy sales_channel_children_read on public.sales_channel_children
  for select to authenticated using (public.is_org_member(organization_id));
create policy channel_sync_outbox_read on public.channel_sync_outbox
  for select to authenticated using (public.is_org_member(organization_id));
grant select on public.sales_channel_children, public.channel_sync_outbox to authenticated;
grant all on public.sales_channel_children, public.channel_sync_outbox to service_role;
