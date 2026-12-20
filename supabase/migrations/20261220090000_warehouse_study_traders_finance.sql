-- Warehouse study batch 3: traders, purchase orders/invoices, finance export.
alter table public.suppliers
  add column if not exists phone text,
  add column if not exists vat_number text,
  add column if not exists payment_terms text,
  add column if not exists address text;

create table if not exists public.supplier_product_prices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  mother_id uuid not null references public.mother_products(id) on delete cascade,
  unit_price_cents integer not null check (unit_price_cents >= 0),
  quantity integer not null default 0 check (quantity >= 0),
  shipping_type text check (shipping_type in ('pakket','brievenbus')),
  created_at timestamptz not null default now()
);
create index if not exists supplier_prices_mother_idx
  on public.supplier_product_prices(organization_id, mother_id, unit_price_cents);

create table if not exists public.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  invoice_number text not null,
  source text not null default 'upload' check (source in ('email','upload','manual')),
  file_name text,
  total_cents integer not null default 0,
  due_date date,
  paid_cents integer not null default 0 check (paid_cents >= 0),
  lines jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (organization_id, supplier_id, invoice_number)
);

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  invoice_id uuid references public.supplier_invoices(id) on delete set null,
  amount_cents integer not null check (amount_cents > 0),
  paid_at date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);

alter table public.purchase_orders
  add column if not exists mother_id uuid references public.mother_products(id) on delete set null,
  add column if not exists quantity integer,
  add column if not exists unit_price_cents integer,
  add column if not exists emailed_at timestamptz;

do $$
declare t text;
begin
  foreach t in array array['supplier_product_prices','supplier_invoices','supplier_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_purchase(organization_id)) with check (public.can_purchase(organization_id))', t || '_write', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
