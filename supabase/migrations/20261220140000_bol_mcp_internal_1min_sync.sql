-- Internal bol MCP read-only sync every minute (Sam 2026-12-20):
-- the 76-tool MCP lives inside surooh-commerce (src/lib/bol-mcp.ts),
-- read tools only during the build phase. Allow a 1-minute interval.
alter table public.sales_channels
  drop constraint if exists sales_channels_sync_interval_minutes_check;
alter table public.sales_channels
  add constraint sales_channels_sync_interval_minutes_check
  check (sync_interval_minutes between 1 and 1440);
alter table public.sales_channels
  alter column sync_interval_minutes set default 1;
update public.sales_channels
  set sync_interval_minutes = 1, next_sync_at = now()
  where provider = 'bol' and status = 'connected' and auto_sync_enabled;
