# Surooh Sync Control Center — V1

Base: `feature/surooh-sync-engine-v1-20261214` at `2d930613dd88a0ec3fcaed49e3e5fc6b12413d82`.
This is a review branch, not an authorization to deploy or contact a real marketplace.

## Interface

The Arabic RTL route `/sync-control` is linked in both desktop and mobile authenticated navigation.
It has four organization-wide KPIs, up to five prioritized account alerts, and three sections:
- **Accounts:** connection verification, latest job and error, age of the last accepted snapshot and FBB observation, active offer counts, search/status filters, scoped links to jobs and reconciliation.
- **Job queue/history:** state and phase, per-step attempt count, retry date/expired lease, imported and enriched counts; filter by state, search by account code/name or exact job UUID, drill into paginated transition events.
- **Reconciliation:** observed vs canonical stock/reference, reason-coded differences and review cases, explicit FBB exclusion, distinction between zero and unknown, search by account/offer/EAN/SKU and account scope.

The existing account-specific engine panel is reused for an administrator's explicit actions. Its credentials, fencing, empty confirmation, retries and permissions remain unchanged. There is no bulk start, cron, worker, price recommendation, outbound dispatch, external notification or publish button. A member without the admin role sees details rather than controls. Read-only refers to marketplace writes: an administrator can still explicitly request an inbound sync using the existing engine after separately approved deployment.

## Data and security

The center uses the app's existing `current_org_id()` organization choice (oldest membership; there is no new organization switcher). SQL explicitly scopes every query to that organization even for users who belong to multiple companies. All projections are security-invoker and inherit RLS. A small security-definer helper returns only channel ID and a credential-binding verification boolean after checking current membership; it does not expose credentials or retailer IDs. No mutation RPCs are added.

`sync_control_overview` returns all-company KPIs, filtered 15-row account page and the five highest-priority alerts in one consistent query snapshot. Search/page do not change KPIs. Jobs and drift are paginated independently (20 and 25 rows) with deterministic ordering and scoped filters.
The dashboard and the active section refresh metadata every 30 seconds when visible, not Bol. Account actions invalidate central queries. Read timestamps are database time, not browser time. Failed queries display an error, rather than treating missing data as zero or stale cached data as current.

Definitions:
- Active accounts are active, real Bol accounts. Disabled/demo accounts remain visible in Accounts but are excluded from offer metrics. A disabled account with an outstanding job is surfaced for cleanup.
- Active jobs include queued, running, retry-wait and awaiting confirmation. Historical jobs remain visible irrespective of account disablement.
- Alerts are one prioritized operational state per account, not an exhaustive incident count. The separate connection, snapshot freshness, and latest-job columns retain the other evidence. Age policy: 24 hours, inherited from Sync Engine preview.
- Counts are active **offer rows**, not unique products, EANs, or additive quantities. FBB is always external-only, even when the account is disconnected. An unbound/unverified connection blocks canonical suggestions even if legacy account status appears connected. Review is all non-matched, non-drift eligible active offer reasons except FBB/inactive. No outbox/stock/canonical reference is changed by monitoring.

## Offline verification

Use Node 24 and existing Bun lockfile:
```sh
bun install --frozen-lockfile
npm test
npm run build
npm run typecheck
```

Tests `test/sync-control-db.mjs` use PGlite and all migrations, synthetic credentials and authorized SQL engine transitions. They cover multi-tenant/multi-membership scoping, permission denial, credential masking, whole-org KPIs beyond page size, search/status filters, alerts, zero/unknown/FBB, stale and unbound accounts, and absence of writes.
`test/sync-control.mjs` covers formatting, pagination and retry/lease clock boundaries.
`test/sync-control-render.mjs` renders the actual React control-center component with in-memory query fixtures (engine and external services mocked), including admin/viewer, empty, loading, and stale-cache error states. It uses Vite in middleware mode with no listener and no environment file. This verifies markup, not real browser interaction.

Before merge: verify migration and PostgREST RLS in a disposable Supabase staging environment, visually inspect the desktop/mobile UI and all actions in a real browser with test accounts, test large organization/query latency and concurrent jobs, and obtain explicit approval. Live Bol, Supabase production, scheduled work and deployments remain out of scope. Existing global ESLint formatting debt is unchanged.
