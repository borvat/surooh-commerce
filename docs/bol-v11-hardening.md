# Bol v11 read-only import hardening

Base: `fix/sgms08-offers-v11-20261212` at `30e0e256e445cb9b370187eaa37a64d8e51ccd87`.
This change is a read-only integration, not a deployment or a live sync authorization.

## Contract and invariants

- Retailer identity is obtained via the official Retailer API with the same token used for reads, including after refresh. Channel credentials, retailer identity, organization, role, and credential version must agree.
- Offers use v11; catalog and FBB inventory use the applicable v10 endpoints. Pagination must finish successfully before applying a snapshot. An explicitly confirmed empty snapshot may retire existing offers; failures retain prior observations.
- An offer snapshot is atomic; quantities, unit and bundle prices, market availability, condition and on-hold status are imported independently for each channel. Missing values are not zero. A stale or superseded import cannot replace a more recent snapshot.
- FBR remains an observation of remote stock, not a mutation of Surooh's canonical stock. FBB inventory is separate per channel and BSKU; it must never propagate into internal stock. An unavailable FBB read is surfaced as stale or unavailable, not as zero.
- Catalog enrichment is separate, keyset-paginated, failure-aware, snapshot-bound and preserves manual corrections.
- Product and listing references cannot cross organizations. Import RPCs require service role plus an authorized actor; obsolete direct import RPCs are revoked. Demo imports do not mix with real retailer data.
- Marketplace writes remain disabled.

Official reference: https://api.bol.com/retailer/public/redoc/v11 ; https://api.bol.com/retailer/public/redoc/v10 .

## Reproduce offline verification

Use Node 24 and Bun with the checked-in lockfile:

```sh
bun install --frozen-lockfile
npm test
npm run typecheck
npm run build
```

`test/offers-v11.mjs` replaces all remote fetches with deterministic fixtures.
`test/bol-v11-db.mjs` applies every checked-in migration to a disposable in-memory PostgreSQL (PGlite) database with local auth shims. Neither test needs marketplace keys nor a Supabase connection.

## Rollout gate (not performed)

Before any merge/deployment, run the migration on an isolated Supabase staging database with representative anonymized existing data, check the complete RLS/API integration and review the branch against the latest main. Reconcile any legacy unbound real channel with existing listings, duplicate retailer mappings, or cross-organization references rather than silently reassigning data. Verify documented payloads against an authorized Bol test account, including pagination and marketplace permissions; check the UI for failed/stale/empty snapshots. Do not send any Bol writes.

The in-memory tests do not replace a staging migration or a live contract check. Repository-wide ESLint has pre-existing formatting and lint failures; do not treat it as a successful check.
