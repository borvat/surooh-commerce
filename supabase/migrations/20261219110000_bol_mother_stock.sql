-- Bol mother stock: ONE physical product, MANY bol EAN offers, ONE pool.
-- A sale under any child EAN reserves from the mother; availability for
-- every EAN = mother on_hand - reserved - safety_buffer (per-EAN cap/floor).
-- New tables only, no seed. RLS org-scoped. NOT applied to any live DB here.
-- bol writes stay disabled; pushes are simulated outbox rows with exact payloads.

create table public.mother_products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sku text not null,
  name text not null,
  on_hand integer not null default 0 check (on_hand >= 0),
  reserved integer not null default 0 check (reserved >= 0 and reserved <= on_hand),
  safety_buffer integer not null default 0 check (safety_buffer >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, sku)
);

create table public.mother_child_offers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  channel text not null default 'bol' check (channel = 'bol'),
  ean text not null check (ean ~ '^[0-9]{8,14}$'),
  bol_offer_id text,
  seller_account text not null,
  fulfillment text not null default 'FBR' check (fulfillment in ('FBR','FBB')),
  mapping_status text not null default 'PENDING' check (mapping_status in ('CONFIRMED','PENDING','IGNORED')),
  stock_cap integer check (stock_cap is null or stock_cap >= 0),
  stock_floor integer check (stock_floor is null or stock_floor >= 0),
  paused boolean not null default false,
  last_pushed_qty integer,
  last_pushed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, ean, seller_account)
);
-- Recipe: single=[(mother,1)], pack of N=[(mother,N)], bundle=many lines.
-- Nested bundles phase 2: lines point at mothers only (no cycles).
create table public.mother_recipe_lines (
  child_offer_id uuid not null references public.mother_child_offers(id) on delete cascade,
  mother_id uuid not null references public.mother_products(id) on delete restrict,
  qty_per_unit integer not null check (qty_per_unit > 0),
  primary key (child_offer_id, mother_id)
);
create index mother_recipe_mother_idx on public.mother_recipe_lines(mother_id);

create table public.mother_reservations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lines jsonb not null default '[]'::jsonb,
  child_offer_id uuid not null references public.mother_child_offers(id) on delete restrict,
  ean text not null,
  external_order_ref text not null,
  quantity integer not null check (quantity > 0),
  state text not null default 'reserved'
    check (state in ('reserved','shipped','cancelled','returned_restocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, external_order_ref, ean)
);

-- Append-only deduction ledger: every movement names source EAN + order.
create table public.mother_stock_ledger (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  mother_id uuid references public.mother_products(id) on delete restrict,
  lines jsonb not null default '[]'::jsonb,
  child_offer_id uuid references public.mother_child_offers(id) on delete restrict,
  ean text,
  external_order_ref text,
  event text not null check (event in ('reserve','ship','release','restock','correction')),
  delta_on_hand integer not null default 0,
  delta_reserved integer not null default 0,
  on_hand_after integer not null,
  reserved_after integer not null,
  reason text not null,
  created_at timestamptz not null default now()
);
create index mother_ledger_mother_idx on public.mother_stock_ledger(mother_id, created_at desc);

-- Simulated bol stock pushes (exact payloads) while BOL_WRITE_ENABLED=false.
create table public.mother_stock_push_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  child_offer_id uuid not null references public.mother_child_offers(id) on delete cascade,
  ean text not null,
  payload jsonb not null,
  state text not null default 'simulated' check (state in ('simulated','queued','sending','sent','failed')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  unique (child_offer_id, state) -- coalesce: one open row per offer
);

alter table public.mother_products enable row level security;
alter table public.mother_child_offers enable row level security;
alter table public.mother_reservations enable row level security;
alter table public.mother_stock_ledger enable row level security;
alter table public.mother_stock_push_outbox enable row level security;
alter table public.mother_recipe_lines enable row level security;

do $$
declare t text;
begin
  foreach t in array array['mother_products','mother_child_offers','mother_reservations',
                           'mother_stock_ledger','mother_stock_push_outbox'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))', t || '_read', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
-- Writes to mother/child definitions: operators. Reservations/ledger/outbox:
-- only via the security-definer RPCs below (no direct authenticated writes).
create policy mother_products_write on public.mother_products for all to authenticated
  using (public.can_operate(organization_id)) with check (public.can_operate(organization_id));
create policy mother_child_write on public.mother_child_offers for all to authenticated
  using (public.can_operate(organization_id)) with check (public.can_operate(organization_id));
grant insert, update on public.mother_products, public.mother_child_offers to authenticated;
-- mother_recipe_lines has no organization_id: scope via its child offer.
create policy mother_recipe_lines_read on public.mother_recipe_lines for select to authenticated
  using (exists (select 1 from public.mother_child_offers co
                  where co.id = child_offer_id and public.is_org_member(co.organization_id)));
grant select on public.mother_recipe_lines to authenticated;
grant all on public.mother_recipe_lines to service_role;
create policy mother_recipe_write on public.mother_recipe_lines for all to authenticated
  using (exists (select 1 from public.mother_child_offers co
                  where co.id = child_offer_id and public.can_operate(co.organization_id)))
  with check (exists (select 1 from public.mother_child_offers co
                  where co.id = child_offer_id and public.can_operate(co.organization_id)));
grant insert, update, delete on public.mother_recipe_lines to authenticated;

create or replace function public.mother_available(_m public.mother_products)
returns integer language sql immutable as $$
  select greatest(0, _m.on_hand - _m.reserved - _m.safety_buffer)
$$;

-- Atomic reserve of `units` of an offer: every recipe component mother is
-- locked (id order, deadlock-safe), checked, then all reserved or none.
create or replace function public.mother_reserve(
  _org uuid, _ean text, _seller_account text, _units integer, _order_ref text)
returns uuid language plpgsql security definer set search_path = public as $$
declare _child public.mother_child_offers; _id uuid; _line record; _mother public.mother_products;
  _lines jsonb := '[]'::jsonb;
begin
  if not public.can_operate(_org) then raise exception 'Not allowed'; end if;
  select * into _child from public.mother_child_offers
   where organization_id = _org and ean = _ean and seller_account = _seller_account;
  if not found then raise exception 'unknown EAN %', _ean; end if;
  if _child.fulfillment = 'FBB' then raise exception 'FBB/LVB never deducts mother stock'; end if;
  if _child.mapping_status <> 'CONFIRMED' then raise exception 'EAN % mapping not confirmed', _ean; end if;
  select id into _id from public.mother_reservations
   where organization_id = _org and external_order_ref = _order_ref and ean = _ean;
  if found then return _id; end if;
  -- lock all component mothers first (id order), check all, then deduct all
  for _line in select rl.mother_id, rl.qty_per_unit from public.mother_recipe_lines rl
                where rl.child_offer_id = _child.id order by rl.mother_id loop
    select * into _mother from public.mother_products where id = _line.mother_id for update;
    if public.mother_available(_mother) < _line.qty_per_unit * _units then
      raise exception 'insufficient mother stock %: need % pieces, available %',
        _mother.sku, _line.qty_per_unit * _units, public.mother_available(_mother);
    end if;
  end loop;
  for _line in select rl.mother_id, rl.qty_per_unit from public.mother_recipe_lines rl
                where rl.child_offer_id = _child.id order by rl.mother_id loop
    update public.mother_products
       set reserved = reserved + _line.qty_per_unit * _units, updated_at = now()
     where id = _line.mother_id returning * into _mother;
    insert into public.mother_stock_ledger
      (organization_id, mother_id, child_offer_id, ean, external_order_ref, event,
       delta_reserved, on_hand_after, reserved_after, reason)
    values (_org, _line.mother_id, _child.id, _ean, _order_ref, 'reserve',
            _line.qty_per_unit * _units, _mother.on_hand, _mother.reserved,
            'bol order via EAN ' || _ean || ' (' || _units || ' unit(s), '
            || (_line.qty_per_unit * _units) || ' pieces of ' || _mother.sku || ')');
    _lines := _lines || jsonb_build_object('mother_id', _line.mother_id,
                                           'pieces', _line.qty_per_unit * _units);
    perform public.mother_plan_pushes(_line.mother_id);
  end loop;
  insert into public.mother_reservations
    (organization_id, lines, child_offer_id, ean, external_order_ref, quantity)
  values (_org, _lines, _child.id, _ean, _order_ref, _units) returning id into _id;
  return _id;
end $$;

create or replace function public.mother_transition(
  _org uuid, _order_ref text, _ean text, _event text)
returns void language plpgsql security definer set search_path = public as $$
declare _r public.mother_reservations; _mother public.mother_products; _line record;
  _from text; _to text;
begin
  if not public.can_operate(_org) then raise exception 'Not allowed'; end if;
  select * into _r from public.mother_reservations
   where organization_id = _org and external_order_ref = _order_ref and ean = _ean for update;
  if not found then raise exception 'no reservation %:%', _order_ref, _ean; end if;
  if _event = 'ship' then _from := 'reserved'; _to := 'shipped';
  elsif _event = 'release' then _from := 'reserved'; _to := 'cancelled';
  elsif _event = 'restock' then _from := 'shipped'; _to := 'returned_restocked';
  else raise exception 'unknown event %', _event; end if;
  if _r.state <> _from then raise exception 'reservation is %, expected %', _r.state, _from; end if;
  for _line in select (e->>'mother_id')::uuid as mother_id, (e->>'pieces')::integer as pieces
                 from jsonb_array_elements(_r.lines) e loop
    update public.mother_products set
      on_hand = on_hand + case when _event = 'ship' then -_line.pieces
                               when _event = 'restock' then _line.pieces else 0 end,
      reserved = reserved + case when _event in ('ship','release') then -_line.pieces else 0 end,
      updated_at = now()
     where id = _line.mother_id returning * into _mother;
    insert into public.mother_stock_ledger
      (organization_id, mother_id, child_offer_id, ean, external_order_ref, event,
       delta_on_hand, delta_reserved, on_hand_after, reserved_after, reason)
    values (_org, _line.mother_id, _r.child_offer_id, _ean, _order_ref, _event,
            case when _event = 'ship' then -_line.pieces when _event = 'restock' then _line.pieces else 0 end,
            case when _event in ('ship','release') then -_line.pieces else 0 end,
            _mother.on_hand, _mother.reserved, _event || ' via EAN ' || _ean);
    perform public.mother_plan_pushes(_line.mother_id);
  end loop;
  update public.mother_reservations set state = _to, updated_at = now() where id = _r.id;
end $$;

-- Simulated pushes for every confirmed FBR offer using this mother whose
-- recipe availability changed. Availability = min floor(avail/qty_per_unit).
create or replace function public.mother_plan_pushes(_mother_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare _n integer := 0; _c record; _target integer;
begin
  for _c in select distinct co.* from public.mother_child_offers co
             join public.mother_recipe_lines rl on rl.child_offer_id = co.id
            where rl.mother_id = _mother_id and co.fulfillment = 'FBR'
              and co.mapping_status = 'CONFIRMED' loop
    select case when _c.paused then 0
                else least(coalesce(_c.stock_cap, 999), 999,
                     min(floor(public.mother_available(m)::numeric / rl.qty_per_unit))::integer)
           end into _target
      from public.mother_recipe_lines rl
      join public.mother_products m on m.id = rl.mother_id
     where rl.child_offer_id = _c.id;
    if _c.stock_floor is not null and _target <= _c.stock_floor then _target := 0; end if;
    if _target is distinct from _c.last_pushed_qty then
      insert into public.mother_stock_push_outbox (organization_id, child_offer_id, ean, payload)
      values (_c.organization_id, _c.id, _c.ean,
              jsonb_build_object('amount', _target, 'managedByRetailer', true))
      on conflict (child_offer_id, state) do update set payload = excluded.payload, created_at = now();
      _n := _n + 1;
    end if;
  end loop;
  return _n;
end $$;
