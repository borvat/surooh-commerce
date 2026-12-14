# Surooh Sync Engine — v1 (operator-driven, read-only)

Base: Bol v11 hardening commit `4adb0c4496f92872d9bebccbc33d6ee59f396851`.
No production deployment, scheduler, actual marketplace requests or database connections were authorized for development. No outbound marketplace dispatch exists.

## Operator experience

On the Bol accounts page (and compact dashboard) an authorized account administrator can start a sync, request a full catalog refresh, resume a queued/due/expired step, confirm an empty snapshot, or cancel. Organization members can inspect durable job history, each transition, and paginated stock/reference reconciliation.

- A normal sync reads all offers and independent FBB inventory, then enriches missing metadata. A forced refresh also revisits already enriched rows.
- A single active job per channel; repeated requests with the same options share that job. Idempotency keys are recorded even for coalesced requests. Reusing an idempotency key with different options fails.
- An atomic snapshot is applied only after a complete verified read. An empty snapshot waits for explicit confirmation of that same job and a new verified read.
- Catalog work is ordered by listing ID, 30 rows per batch, tied to the committed snapshot and credential revision. Each batch checkpoint and all its updates commit together. Failed individual catalog records remain eligible for a subsequent run; the job reports partial completion.
- Each step has a 30-minute exclusive lease and a random execution fence (private to the backend). Reclaim or cancel invalidates the former execution; an expired/rotated execution cannot commit.
- A transient HTTP 429, selected 5xx, or network failure is eligible for four total attempts for that step, with durable 15s/60s/240s backoff and any longer valid Retry-After (up to 24 hours; longer delays require operator review). Authorization/identity/other failures stop without retrying automatically. A successful batch resets the step attempt count.
- Each transition records actor, phase, state, attempt, counters and a bounded error code. Raw upstream bodies, tokens, keys and exception messages are never persisted in the queue/log.
- Cancellation preserves observations already applied, fences pending operations, and never rolls back a completed snapshot.

## Safety boundaries

All mutations are service-only RPCs with the actor supplied from verified JWT middleware. SQL rechecks organization and admin role under a channel lock. The browser receives a strictly selected metadata projection: credential revision, retailer binding and lease token are not exposed through the queue table privileges. Jobs and their events have organization-scoped RLS. The browser cannot edit sync evidence timestamps.

The preview is a SQL security-invoker view using the existing canonical BOM/stock calculation and channel buffer/cap, capped at 999. It compares observed Bol stock and the *raw* observed reference with the canonical reference. FBB, inactive/unconfirmed listings, unknown stock, missing source/model, stale snapshots (24-hour policy), and disconnected/demo channels are blocked. A missing master reference is explicitly marked. Preview is informational: it creates no outbox records, does not modify stock, and has no publish button. Price data is imported by the snapshot; outbound price recommendations are intentionally excluded until an authoritative pricing/margin policy exists.

The Bol write kill switch and database live-write CHECK remain unchanged. Existing inventory_outbox is not a worker for this queue and is not dispatched. The previous direct import/enrichment UI entrypoints are replaced by the durable engine.

## Run locally (offline contract tests)

Node 24 and Bun with the lockfile:

```sh
bun install --frozen-lockfile
npm test
npm run typecheck
npm run build
```

`test/sync-engine.mjs` tests the step runner with injected fake adapters, including no-claim behavior, lost responses and typed retry classification.
`test/sync-engine-db.mjs` applies all migrations to a disposable PGlite PostgreSQL database with local auth shims. It tests permissions, idempotency, lease fencing, retry/backoff, atomic failure, account isolation, empty confirmation, cancellation, catalog checkpoint/partial completion, reconciliation, and credential rotation.
The existing Bol v11 mocked API and SQL regression tests are retained.

## Next gate — requires separate approval

This release intentionally does not start a cron, background worker or deploy. Clicking start/resume executes up to eight steps in the browser-initiated server flow. Closing a tab does not discard committed checkpoints; a user can resume when due (or after a lease expires). Only job metadata is periodically refreshed in the UI. A scheduler/worker for unattended execution is a separate deployment decision and can reuse the single-step contract.

The complete offers/FBB snapshot is one atomic remote step; a very large account or host request limit could still require a future staged/page-checkpoint ingestion design. Verify hosting time limits and representative account sizes in a separate staging environment. Validate real Supabase/PostgREST RLS, the migration/preflight from existing data, Arabic UI interaction, Bol test-account contracts and rate limiting before any merge. PGlite tests use a single database connection and simulate competing claims instead of a multi-process isolation test. Real concurrent database sessions and interrupted requests should be included in staging. Repository-wide legacy lint problems are known; no deployment or CI run is implied by local passing checks.
