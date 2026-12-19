# Staging apply (ready, not applied)
Pre-checks: 1) backup snapshot + record id/time. 2) row counts of
organizations/products/orders; confirm staging has no production data.
3) Apply migrations in filename order 20261219070000..20261219160000,
one at a time, stop at first error, record last success.
4) Isolation proof: two fake orgs + real JWTs; org A select/insert/
update/delete on org B rows must fail/return 0 in every new table.
5) Regenerate Supabase types; rerun bun test/typecheck/lint/build.
