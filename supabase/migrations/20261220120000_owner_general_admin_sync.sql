-- Manual sync by the general supervisor (owner) failed with
-- 'Only admins can import': staging's has_org_role may predate the
-- owner-satisfies-admin rule, and the server sync engine calls the RPCs
-- with the new sb_secret_ key, where auth.role() (JWT claim) is absent.
-- Redefine has_org_role completely: service role (any signal PostgREST
-- exposes), owner satisfies admin, exact role otherwise. Anon (no uid,
-- no service signal) still fails.
create or replace function public.has_org_role(_org uuid, _roles public.app_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.role() = 'service_role', false)
      or coalesce(current_setting('request.jwt.claim.role', true) = 'service_role', false)
      or coalesce(
           (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
             = 'service_role', false)
      or exists (
           select 1 from public.organization_members
           where organization_id = _org and user_id = auth.uid()
             and (role = any(_roles) or (role = 'owner' and 'admin' = any(_roles)))
         )
$$;
revoke execute on function public.has_org_role(uuid, public.app_role[]) from public, anon;
grant execute on function public.has_org_role(uuid, public.app_role[]) to authenticated, service_role;
