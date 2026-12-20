# Isolated test deployment and recovery

## Protect the target

Use a disposable project with its own Auth, PostgreSQL and server secrets. Verify the exact project, branch, web service, cron target and database independently. Do not rely on a service name, repository defaults or the project identifier in the CLI configuration. Keep all external channels, webhooks, mail delivery and job dispatch disabled in the laboratory. The browser build must point only to its test API. A copied database containing operational credentials is unsuitable.

Use the same revision of the application, generated types and ordered SQL files. Record its full commit hash, the migration list and the test clock. Run the tests from the README before starting. Avoid pushing to any branch tracked by a worker with operational data.

## Migration paths

- **New installation**. Use the local Supabase stack or a fresh database with Supabase roles and Auth helpers. Apply every file in `supabase/migrations` once, ordered by filename, in separate transactions. `20261219090000_prepare_warehouse_roles.sql` commits enum labels before the original phase-one file can use them. Do not wrap the entire directory in a single transaction.
- **Existing disposable installation**. Inspect the migration history first. The enum prelude is intentionally earlier than the phase-one file. Its five `ADD VALUE IF NOT EXISTS` operations are safe on a clone that already has these labels. Review the complete pending list, including any earlier versions, before applying. With the Supabase CLI, review an explicitly targeted `db push --dry-run --include-all` plan on the isolated installation. Never repair a remote history blindly. Stop on any unexpected pending version or schema difference. Rehearse on a copy with synthetic records.
- **Failure**. Stop writers and record the failing file. Inspect its rolled-back transaction. Keep the previous application and database pair intact while testing a forward fix or the restore path below.
- **Access**. A verified identity calls `bootstrap_user` and receives a profile. Seed the first test organization and an owner membership for the disposable identity using the isolated administrator. Existing users are associated through the owner interface. An administrator needs an assigned shop if the organization has stores. A staff code identifies a membership. Authentication remains personal. Disable a member and verify the next statement cannot read that organization.

## Reconcile a populated clone

Use consistent read snapshots before and after the migration, and again after restoring. Keep evidence private. Compare per-company counts and a digest over ordered mother balances, child relationships and recipe lines. Record the last stock movement, order totals and last issued document numbers.

```sql
select organization_id, count(*) as products,
       sum(on_hand) as physical, sum(reserved) as reserved,
       sum(greatest(0, on_hand - reserved - safety_buffer)) as available
from public.mother_products group by organization_id order by organization_id;

select organization_id, count(*) as offers, sum(pieces_from_mother) as recipe_units
from public.mother_child_offers group by organization_id order by organization_id;
```

The sum of pack sizes is a consistency check only. Never sum offers to derive physical inventory. Establish an initial balance from the highest eligible FBR observation. Preserve manual corrections and mappings. The per-channel `inventory_from` boundary prevents importing the historical book a second time. Reconcile pre-existing open orders before any operational cutover. Resolve shortages and ambiguous mappings through the review queue.

## Read pipeline

Test the source adapter with synthetic HTTP responses. The one-minute scheduler has both an in-app trigger and an external HTTP contract. They share a database lease. The job endpoint accepts `POST /api/cron/bol-sync` with `x-cron-secret` matched against `SYNC_CRON_SECRET`. A disabled lab must reject this endpoint. Never place the secret in a URL or a browser variable. There is no need to point an external schedule at the test deployment.

An authorized reader requires an active verified retailer, organization-bound credentials and a separate review of the channel UUID. Pin `BOL_READ_CHANNEL_ID` to the authorized channel for any supervised reading. Keep the credentials key stable in the server secret manager. Inspect `channel_sync_runs` and the per-source timestamps on `/channels`. Confirm a failed page cannot advance a source, an HTTP 429 defers further catalog work, and a delayed response cannot finish another run. Six invoice windows must all succeed before an empty result is accepted. An existing order total alone cannot supply item prices for ranking or invoicing.

## Acceptance checks

1. Have two test organizations and independent sessions. Check direct URLs, RPCs and table reads after suspension and delegation. A role on one company cannot grant finance access in another.
2. Use several offers for one product. Reserve two packs of six against 500 units, retry the event, then cancel before dispatch. Available stock should be 488, 488 and 500. A platform-fulfilled order must leave it unchanged. An inspected return may restock only once.
3. Reopen the product, its shipment and the stock ledger. Verify the saved component quantities, bin, packing option and final picking quantity. A reprint must preserve the identifier.
4. Verify the dashboard with a dataset over 1,000 records. Compare the Amsterdam day and open queues separately. Interrupt a read and verify the warning and retained values. A successful empty read may display zero.
5. Check per-company invoice prefixes, missing-price recovery, cancellation credits, supplier invoice acceptance, count approvals, internal messages and export permissions.

## Recovery rehearsal

Use `pg_dump --format=custom` on the isolated source with an approved local connection profile. Record a checksum of the dump. Provision matching roles in an **empty, separate** destination. Use `pg_restore --exit-on-error --single-transaction` there. Do not restore over the running database. Verify the before/after balances, row counts, recipes, memberships and document sequence. Pair the previous revision with the pre-change database and run the acceptance checks there. A JSON inventory export does not contain the full database or Auth service. A real release requires a separate plan for post-snapshot events, identities and external storage.
