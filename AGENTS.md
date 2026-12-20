<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->


- All business data is scoped by organization_id with RLS via is_org_member/has_org_role; legacy global user_roles is unused — multi-company safety.
- Stock ownership lives on listings/order lines (FBR=INTERNAL reserves BOM parts, FBB=BOL never touches internal stock); EAN is only a matching hint.
- Marketplace stock writes go only through inventory_outbox (idempotency key, one queued/sending per listing); sales_channels.live_write_enabled is CHECK-locked false until a later migration.
- bol credentials: Client Secret AES-GCM encrypted with BOL_CREDENTIALS_KEY in server functions (src/lib/bol.server.ts); channel_credentials has no browser access, UI sees only last4/status via channel_credential_status() — why: no readable secrets.
- CSV imports are SECURITY DEFINER import_* RPCs: validate-only mode first, apply is all-or-nothing in one transaction.
- run_acceptance_test() executes the brief scenario inside a subtransaction and always rolls back.
- bol-first workflow: imported offers create catalog products; stock items use hidden 1:1 components and bundles reference products — why: owner starts from bol, not abstract parts. Arabic RTL nav: الرئيسية, منتجات bol, البندلات, المخزون, الطلبات, حسابات bol, السجل, الإعدادات.
- Suggestions live on /review (same product, multipacks, variants, needs review); variants share family_key but never stock — why: distinct packs/colours are distinct stock.
- Product corrections override bol colour/pack per offer and name per product; suggestions prefer overrides and bol refresh preserves corrected names — why: marketplace metadata can be wrong.
- Direct bol links use the webshop bolProductId resolved from EAN and stored per offer during enrichment; never link to EAN search — why: the owner needs the actual product page.
- bol writes are STOCK-ONLY behind env kill switch BOL_WRITE_ENABLED=true (Sam approved 2026-12-20); unset/false = read-only, price/reference/forSale blocked in assertBolWritesEnabled before any fetch — why: staged activation, one account first.
- Product intelligence (src/lib/product-intelligence.ts) scores same/multipack/variant suggestions with evidence+conflicts; rejections persist in product_review_decisions — why: name similarity alone is unsafe.
- merge_products never sums stock (>1 stocked side needs _keep_target or _stock_value), confirms target+source active offers in one transaction, and requires ONE master_reference (keeps a single existing one, refuses overwrite, owner picks via _master_reference when none/conflicting); plan_stock_sync gives every confirmed FBR offer the same canonical target (cap 999), FBB/unconfirmed excluded, outbox never dispatched — why: one product, one stock pool, one reference.
- Product Master: structured attributes live in product_attributes (source bol|imported|inferred|manual, status confirmed|suggested|conflict|unknown) resolved by src/lib/product-master.ts with precedence manual > bol > inferred; offers disagreeing on a critical attribute become a conflict — why: future suggestions must use sourced data, not title guesses.
- Families are product_families + products.family_id (organisational only, never shared stock); relationship kind is products.relationship_type (MULTIPACK|BUNDLE|KIT|SET) + relationship_status, with bom_lines still driving availability — why: explicit relationship types without replacing the safe engine.
- Unified stock: a canonical product owns ONE stock pool and ONE master_reference; every confirmed FBR offer's target qty = canonical available (cap 999) and target ref = master_reference, computed in src/lib/unified-stock.ts; bol quantities/references are drift observations, never summed, and SUGGESTED offers are excluded — why: many EANs are sales representations of the same physical product.
- Same-product linking: compareSame hard-blocks only when both sides have confirmed non-inferred Product Master values that differ (brand, model/mpn, color, size, pack, unit qty); title-derived/unknown/offer-conflict values are warn-only — why: title guesses must never block the owner.- Store registration is step 1 (/store): org profile + per-channel store profile (store_name, logo_data, legal/KvK/VAT/address/contact/description, typed columns on sales_channels, legacy company jsonb kept in step); completeness in src/lib/store-profile.ts. Bol sync is AUTOMATIC (auto_sync_enabled + sync_interval_minutes, default 15m): in-app scheduler in authenticated Shell + POST /api/cron/bol-sync (x-cron-secret = SYNC_CRON_SECRET) for nobody-logged-in; engine src/lib/auto-sync.server.ts syncs retailer/offers/stock/open-orders, lock + backoff + channel_sync_runs log; manual button is fallback only — why: Sam 2026-12-20, no manual pull.
