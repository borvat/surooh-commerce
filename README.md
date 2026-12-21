# Surooh Commerce

Private development baseline imported from the existing Bundle Stock Lovable project.

Status: source snapshot for development and review; NOT production certified.

- Multi-account bol.com operation has not been end-to-end tested.
- Outbound bol.com changes are disabled by BOL_WRITE_ENABLED=false in src/lib/bol.server.ts.
- Use a separate staging database; never connect this deployment to the Lovable production database.
- Never commit .env, API keys, customer exports or marketplace credentials.
- Supabase migrations define schema, not backups of production data.
- Review database migrations and tenant isolation/RLS before applying.
- Test multi-company accounts, shared inventory, bundles, order reservations, read-only import, and reconciliation before live operations.

Delivery gates: complete source audit, clean build, isolated staging migrations, account isolation tests, bol read-only integration, and approved production readiness assessment.

Stockitup is a functional benchmark; its source code has not been copied.

## Run locally
```bash
bun install --frozen-lockfile
cp .env.example .env   # fill Supabase values; BOL_WRITE_ENABLED stays false
bun run dev
```
## Verify
```bash
bun run check   # typecheck + lint + tests + build
```
Database: schema in `supabase/migrations/` (historical files are immutable),
demo data only in `supabase/seed.sql`. CI runs the same checks on every PR.

## Bol source ownership

Bol is the source of marketplace facts. Use one live ingestion owner per
retailer and scope; applications that need the same data should consume the
owner's verified read projection instead of polling the same live credentials.
See [runtime ownership and cleanup](docs/bol-runtime-ownership.md) before
connecting a copy, setting up a scheduler, or retiring an existing reader.
