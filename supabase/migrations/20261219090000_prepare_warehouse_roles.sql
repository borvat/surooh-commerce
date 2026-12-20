-- PostgreSQL requires a commit between ADD VALUE and the first use of an
-- enum label. Keep the historical phase 1 migration intact on existing DBs.
alter type public.app_role add value if not exists 'owner';
alter type public.app_role add value if not exists 'ops';
alter type public.app_role add value if not exists 'purchasing';
alter type public.app_role add value if not exists 'accounting';
alter type public.app_role add value if not exists 'readonly';
