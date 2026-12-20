-- Warehouse study batch 4: warehouse counts, permissions, chat, settings.
create table if not exists public.warehouse_counts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  mother_id uuid references public.mother_products(id) on delete set null,
  barcode text,
  location_code text,
  counted_qty integer not null check (counted_qty >= 0),
  system_qty integer,
  variance integer generated always as (counted_qty - coalesce(system_qty, 0)) stored,
  actor_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.section_permissions (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null,
  section text not null,
  allowed boolean not null default true,
  granted_by uuid,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id, section)
);

create table if not exists public.member_status (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null,
  disabled boolean not null default false,
  supervisor_email text,
  primary key (organization_id, user_id)
);

create table if not exists public.institution_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  requested_by uuid,
  institution_name text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  kind text not null default 'team' check (kind in ('team','admin','notification')),
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  sender_id uuid,
  sender_email text,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_thread_idx
  on public.chat_messages(thread_id, created_at);

create table if not exists public.platform_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  language text not null default 'ar',
  currency text not null default 'EUR',
  notifications boolean not null default true,
  backup_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['warehouse_counts','section_permissions','member_status',
                           'institution_requests','chat_threads','chat_messages','platform_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_operate(organization_id)) with check (public.can_operate(organization_id))', t || '_write', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
-- Chat: any org member may post (supervisor/seller/warehouse).
drop policy if exists chat_messages_write on public.chat_messages;
create policy chat_messages_write on public.chat_messages for insert to authenticated
  with check (public.is_org_member(organization_id));
drop policy if exists chat_threads_write on public.chat_threads;
create policy chat_threads_write on public.chat_threads for insert to authenticated
  with check (public.is_org_member(organization_id));
