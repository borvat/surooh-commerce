-- DB-F01: NULL channel_id bypassed orders_channel_ext_uniq (NULLs never
-- compare equal), so the same external_ref could create duplicate orders
-- and reservations. Replace it with an org-scoped index that coalesces a
-- missing channel to the zero UUID, so (org, channel-or-none, external_ref)
-- is unique whenever external_ref is present.
drop index if exists public.orders_channel_ext_uniq;
create unique index orders_org_channel_ext_uniq
  on public.orders (
    organization_id,
    coalesce(channel_id, '00000000-0000-0000-0000-000000000000'::uuid),
    external_ref
  )
  where external_ref is not null;
