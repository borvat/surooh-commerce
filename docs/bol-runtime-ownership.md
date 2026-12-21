# Bol runtime ownership and cleanup

The original Bundle Stock project, the Surooh Commerce source repository, and
its various deployments are different things. Copying the source does not
transfer ownership of Bol access. A published demo may still contain runtime
code; a branch name alone does not tell whether a scheduler is using it.

| Surface | Intended data role | Verification before changing live state |
| --- | --- | --- |
| bol retailer | Authority for orders, offers, and issued shipment facts | Match retailer and data scope; keep writes off for this cleanup. |
| Approved ingestion deployment | Sole direct reader for overlapping operational scopes | Pin identity, document scheduler and lease, and reconcile a fresh successful cycle for orders and shipments. |
| Historical test / Lovable | No live credentials or direct automated read by default | Check runtime logs and connection state; preserve original DB, history and rollback. |
| SAM and downstream systems | Authenticated consumer of an approved read feed where scope overlaps | Identify actual callers and dependencies; prove report parity before pausing existing direct reads. |

Before removing a duplicate reader: confirm its target and latest successful
run, confirm who uses its output, and preserve a rollback. Pause at the
scheduler/caller first; do not revoke a shared credential to stop just one
caller. After the pause, verify that the sole approved reader still advances
both order and shipment timestamps, that the retired caller has no new
successful runs, and that consumers do not mistake stale data for live data.
Keep operators' work, history, migrations, and verified records intact.

The active server entrypoint uses `SYNC_CRON_SECRET` to gate
`POST /api/cron/bol-sync`. The unreferenced `CRON_SECRET` helper is not part
of this route. Never express credential values in source or diagnostics.
Do not start a live reader from a development, demo, or review deployment.
