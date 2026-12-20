-- bol read-only pull (Sam 2026-12-20: reading only, no order confirmation,
-- no new bol writes): orders, shipments/labels, returns, invoices for the
-- connected account (IBBO). Raw payload kept; nothing is sent back to bol.
create table if not exists public.bol_readonly_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  channel_id uuid not null references public.sales_channels(id) on delete cascade,
  kind text not null check (kind in ('order','shipment','return','invoice')),
  external_id text not null,
  status text,
  amount_cents integer,
  occurred_at timestamptz,
  raw jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now(),
  unique (channel_id, kind, external_id)
);
create index if not exists bol_readonly_records_idx
  on public.bol_readonly_records(organization_id, kind, occurred_at desc);
alter table public.bol_readonly_records enable row level security;
drop policy if exists bol_readonly_records_read on public.bol_readonly_records;
create policy bol_readonly_records_read on public.bol_readonly_records
  for select to authenticated using (public.is_org_member(organization_id));
grant select on public.bol_readonly_records to authenticated;
grant all on public.bol_readonly_records to service_role;
