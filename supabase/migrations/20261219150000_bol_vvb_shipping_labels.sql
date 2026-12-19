-- bol shipping labels (Sam correction 2026-12-19: bol itself gives labels).
-- Verzenden via bol (VVB, offer deliveryCode=VVB, distributionParty=BOL)
-- and regular bol labels beside own-carrier and LVB. Simulated only:
-- no live label purchase, bol writes stay disabled. New tables, no seed,
-- RLS org-scoped. NOT applied to any live DB.

create table public.bol_account_shipping_defaults (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  seller_account text not null,
  default_method text not null default 'bol_label'
    check (default_method in ('vvb','bol_label','own_carrier','lvb')),
  -- Registration is dashboard-only (Instellingen > Diensten); null = غير مثبت.
  vvb_registered boolean,
  updated_at timestamptz not null default now(),
  primary key (organization_id, seller_account)
);

create table public.bol_shipping_labels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  seller_account text not null,
  bol_order_id text not null,
  order_items jsonb not null,
  method text not null check (method in ('vvb','bol_label')),
  shipping_label_offer_id text not null,
  shipping_label_id text,
  transporter_code text check (transporter_code in ('TNT','DHLFORYOU','AMPERE','TNT_BRIEF','DPD','GLS')),
  label_type text check (label_type in ('PARCEL','MAILBOX')),
  track_and_trace text,
  label_price_cents integer check (label_price_cents >= 0),
  valid_until_date date,
  handover_details jsonb,
  -- Payment triggers at shipment registration with shippingLabelId.
  charged boolean not null default false,
  print_count integer not null default 0 check (print_count >= 0),
  simulated boolean not null default true check (simulated),
  create_payload jsonb not null,
  ship_payload jsonb,
  created_at timestamptz not null default now(),
  unique (organization_id, seller_account, bol_order_id, shipping_label_offer_id)
);

alter table public.bol_account_shipping_defaults enable row level security;
alter table public.bol_shipping_labels enable row level security;

create policy bol_account_shipping_defaults_read on public.bol_account_shipping_defaults
  for select to authenticated using (public.is_org_member(organization_id));
create policy bol_shipping_labels_read on public.bol_shipping_labels
  for select to authenticated using (public.is_org_member(organization_id));

grant select on public.bol_account_shipping_defaults, public.bol_shipping_labels to authenticated;
grant all on public.bol_account_shipping_defaults, public.bol_shipping_labels to service_role;
