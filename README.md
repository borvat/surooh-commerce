# Surooh Commerce

An Arabic, right-to-left workspace for catalog, inventory and order operations. It uses TanStack Start, React, Supabase Auth and PostgreSQL. This branch is for isolated verification. It carries no authorization to release to operational services.

## Start a development workspace

1. Use a separate Supabase project or a local stack with disposable users. Read the [database and rollback guide](docs/staging-apply.md) before applying migrations.
2. Install Bun, copy `.env.example` to an untracked `.env`, and supply **only** the disposable project's URL and keys. Use the same project in the browser and on the server. Keep service keys server-side.
3. Run `bun install --frozen-lockfile` then `bun run dev`. Open `/` and use an existing test identity. Membership is assigned per organization. Signing in grants no company access by itself.

Keep `ISOLATED_COMMERCE=true` and `VITE_ISOLATED_DEMO=true` in test builds. They block marketplace reads and visibly label the test session. Leave `VITE_LAB_ROLE_PICKER=false` in a standalone checkout. The optional link requires a separate loopback test harness. The repository does not provide an authentication shortcut. Use network isolation and dedicated credentials as well as the application flags.

## Verify the branch

```sh
bun install --frozen-lockfile
bun run check
bun run test:postgres
```

`check` runs TypeScript, ESLint, Bun tests and the production build. The separate database suite needs Python 3 and PostgreSQL 15+ server and client tools, under a non-root account. It brings up a temporary Unix-socket cluster, ignores inherited database connection settings, creates minimal auth helpers, replays every migration in its own transaction and runs permission, concurrency and ledger assertions. To select a toolchain use `python3 -B tests/run-postgres.py --bindir /path/to/pg/bin --psql /path/to/psql`. The auth fixtures test the database role contract. Verify the actual identity provider independently.

## Application map

| Route                             | Responsibility                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------- |
| `/dashboard`                      | Amsterdam business day, full open queue, exceptions and product drilldowns      |
| `/store` and `/channels`          | Registration, invoice preferences, supervisor assignment and per-source history |
| `/mothers`                        | Product identity, child offers, packs, bundles and stock history                |
| `/orders` and `/order-flow`       | Fulfilment, inspection, packing PDFs, direct orders and ranking                 |
| `/traders`                        | Supplier terms, purchase orders, receipts and recorded payments                 |
| `/finance`                        | Sales and expense reports, invoice exports and credit documents                 |
| `/warehouse`                      | Bins, count differences, review and movement history                            |
| `/users`, `/chat` and `/settings` | Company access, internal messages and preferences                               |

Shared controls live in `src/components/commerce`. `src/lib/commerce-queries.ts` loads paged company data under row-level security. `src/lib/commerce.ts` and `src/lib/finance-report.ts` calculate daily, order and return totals. Ordered database migrations implement transactional commands and enforce permissions even for direct callers. Generated types live in `src/integrations/supabase/types.ts`.

## Operational boundaries

- A stock pool belongs to a mother product. A sale snapshots its pack size and components. Merchant-fulfilled orders use one reservation ledger. Marketplace fulfilment never consumes that pool.
- The retailer transport accepts only the internal read allowlist. This release blocks marketplace modifications, including stock rewrites and creation of new export jobs, even with an inherited write flag. Existing labels may be read. Internal picking sheets are identified separately.
- A failed refresh retains the last complete read and raises an error. Missing costs and unverified sources remain unknown. Synthetic data, credentials, operational dumps and private acceptance evidence do not belong in this repository.
- Internal approvals, payment records and document exports have no external payment or email side effects. Full accounting, tax settlement and payment matching are outside this release.
- Verify every branch consumer before merging. A scheduled worker may update independently of the web service.
