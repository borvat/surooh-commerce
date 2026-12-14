// In-process PostgreSQL. No environment variables, no real Supabase, no remote API.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const [orgA, orgB, adminA, adminB, viewer, a, a2, b] = Array.from({ length: 8 }, randomUUID);
const info = (id) => ({ retailerId: id, displayName: "Fixture retailer" });
const offer = (index = 1, extra = {}) => ({
  offerId: "offer-" + index,
  ean: "08912345678901",
  title: null,
  reference: "OBS",
  modifiedAt: "2026-12-12T08:00:00Z",
  stock: 9,
  correctedStock: 7,
  fulfilmentMethod: "FBR",
  forSale: true,
  countries: ["NL"],
  onHoldByRetailer: false,
  managedByRetailer: false,
  countryAvailabilities: [{ countryCode: "NL", forSale: true }],
  unitPrice: 12.99,
  bundlePrices: [{ quantity: 1, unitPrice: 12.99 }],
  condition: "NEW",
  conditionDetails: { category: "NEW" },
  bolProductId: "9200000066291279",
  ...extra,
});
test("Surooh Sync Engine durable SQL contract", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
      grant usage on schema auth to public;`);
    for (const f of readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
    }
    const query = (sql, params = []) => db.query(sql, params);
    const one = async (sql, params = []) => (await query(sql, params)).rows[0];
    const rpc = async (name, args) =>
      (
        await one(
          "select public." +
            name +
            "(" +
            args.map((_, i) => "$" + (i + 1)).join(",") +
            ") as value",
          args,
        )
      ).value;
    const role = async (r = "", u = "") => {
      await db.exec("reset role");
      await query("select set_config('request.jwt.claim.sub',$1,false)", [u]);
      if (r) await db.exec("set role " + r);
    };
    await query(
      "insert into organizations(id,name,slug) values($1,'A','sync-a'),($2,'B','sync-b')",
      [orgA, orgB],
    );
    await query(
      "insert into organization_members(organization_id,user_id,role) values($1,$2,'admin'),($1,$3,'viewer'),($4,$5,'admin')",
      [orgA, adminA, viewer, orgB, adminB],
    );
    for (const [id, org, code] of [
      [a, orgA, "A1"],
      [a2, orgA, "A2"],
      [b, orgB, "B1"],
    ])
      await query(
        "insert into sales_channels(id,organization_id,code,name,provider) values($1,$2,$3,$3,'bol')",
        [id, org, code],
      );
    const connect = (actor, ch, rev, rid) =>
      rpc("bol_store_connection", [
        actor,
        ch,
        rev,
        JSON.stringify(info(rid)),
        "fake-client",
        "fake-ciphertext",
        "fake-iv",
      ]);
    await role("service_role");
    const av = await connect(adminA, a, null, "101");
    await connect(adminA, a2, null, "102");
    await connect(adminB, b, null, "201");
    const enqueue = (actor, ch, request = randomUUID(), force = false) =>
      rpc("sync_enqueue", [actor, ch, request, force]);
    const claim = (actor, ch, j) => rpc("sync_claim", [actor, ch, j]);
    const commit = (actor, ch, j, c, rows, inventory = null) =>
      rpc("sync_commit_snapshot", [
        actor,
        ch,
        j,
        c.lease,
        JSON.stringify(info(c.retailer)),
        JSON.stringify(rows),
        inventory === null ? null : JSON.stringify(inventory),
      ]);
    const fail = (actor, ch, j, c, code, after = 0) =>
      rpc("sync_fail", [actor, ch, j, c.lease, code, after]);
    const catalogRows = (actor, ch, j, c) => rpc("sync_catalog_rows", [actor, ch, j, c.lease]);
    const commitCatalog = (actor, ch, j, c, rows) =>
      rpc("sync_commit_catalog", [actor, ch, j, c.lease, JSON.stringify(rows)]);
    const job = (j) => one("select * from sync_jobs where id=$1", [j]);
    const listing = (ch, id = "offer-1") =>
      one("select * from channel_listings where channel_id=$1 and external_offer_id=$2", [ch, id]);
    const rowPayload = (row, force = false, ok = true) => ({
      id: row.id,
      ean: row.external_ean,
      snapshotAt: row.last_synced_at,
      force,
      ok,
      title: "Fixture product",
      colour: null,
      pack: null,
      contents: null,
      imageUrl: null,
      bolProductId: row.bol_product_id,
    });
    let j, bjob, r2, c;
    await t.test(
      "service-only mutations, tenant isolation, idempotency and one active job",
      async () => {
        const r1 = randomUUID();
        r2 = randomUUID();
        await assert.rejects(enqueue(viewer, a), /access denied/);
        await assert.rejects(enqueue(adminA, b), /access denied/);
        j = await enqueue(adminA, a, r1);
        assert.equal(await enqueue(adminA, a, r1), j);
        assert.equal(await enqueue(adminA, a, r2), j);
        await assert.rejects(enqueue(adminA, a, r1, true), /different options/);
        await assert.rejects(enqueue(adminA, a, randomUUID(), true), /active sync/);
        bjob = await enqueue(adminB, b);
        await role("authenticated", viewer);
        const visible = await query("select id,state from sync_jobs");
        assert.deepEqual(visible.rows, [{ id: j, state: "queued" }]);
        assert.equal((await one("select count(*)::int n from sync_job_events")).n, 1);
        await assert.rejects(query("select lease_token from sync_jobs"), /permission denied/);
        await assert.rejects(query("update sync_jobs set state='failed'"), /permission denied/);
        await assert.rejects(claim(adminA, a, j), /permission denied/);
        await role("anon");
        await assert.rejects(query("select id from sync_jobs"), /permission denied/);
        await role("service_role");
        await assert.rejects(claim(adminA, b, bjob), /access denied/);
        await assert.rejects(claim(adminA, a, bjob), /access denied/);
      },
    );
    await t.test(
      "exclusive claim, rate limit backoff, atomic snapshot and safe failure",
      async () => {
        c = await claim(adminA, a, j);
        assert.equal(c.claimed, true);
        assert.deepEqual(await claim(adminA, a, j), { claimed: false, state: "running" });
        const fbb = offer(2, { fulfilmentMethod: "FBB" });
        const inventory = [
          { bsku: "1001", ean: fbb.ean, regularStock: 20, gradedStock: 1, title: "Fixture" },
        ];
        await assert.rejects(
          commit(adminA, a, j, c, [offer(), fbb], [{ ...inventory[0], regularStock: -1 }]),
          /check constraint/,
        );
        assert.equal(await listing(a), undefined);
        assert.equal((await job(j)).state, "running");
        assert.equal(await fail(adminA, a, j, c, "RATE_LIMIT", 100), "retry_wait");
        const wait = await one(
          "select extract(epoch from (available_at-now()))::int sec from sync_jobs where id=$1",
          [j],
        );
        assert.ok(wait.sec >= 99);
        assert.deepEqual(await claim(adminA, a, j), { claimed: false, state: "retry_wait" });
        await query("update sync_jobs set available_at=now()-interval '1 second' where id=$1", [j]);
        const c2 = await claim(adminA, a, j);
        assert.notEqual(c2.lease, c.lease);
        await assert.rejects(commit(adminA, a, j, c, [offer()]), /lease expired/);
        assert.equal(await commit(adminA, a, j, c2, [offer(), fbb], inventory), "queued");
        const s = await job(j);
        assert.equal(s.phase, "catalog");
        assert.equal(s.snapshot_result.imported, 2);
        assert.equal(s.snapshot_result.fbb_items, 1);
        assert.equal((await listing(a)).unit_price, "12.99");
        assert.equal(
          (await one("select regular_stock from bol_fbb_inventory where channel_id=$1", [a]))
            .regular_stock,
          20,
        );
        assert.equal((await one("select count(*)::int n from inventory_outbox")).n, 0);
        assert.equal(await listing(b), undefined);
      },
    );
    await t.test(
      "catalog checkpoint is atomic and rejects incorrect payload; aliases remain idempotent",
      async () => {
        c = await claim(adminA, a, j);
        const rows = await catalogRows(adminA, a, j, c);
        assert.equal(rows.length, 2);
        await assert.rejects(commitCatalog(adminA, a, j, c, []), /batch changed/);
        assert.equal((await job(j)).catalog_processed, 0);
        assert.equal(
          await commitCatalog(
            adminA,
            a,
            j,
            c,
            rows.map((x) => rowPayload(x)),
          ),
          "succeeded",
        );
        const s = await job(j);
        assert.equal(s.catalog_processed, 2);
        assert.ok(s.finished_at);
        assert.equal(await enqueue(adminA, a, r2), j);
        await assert.rejects(
          commitCatalog(
            adminA,
            a,
            j,
            c,
            rows.map((x) => rowPayload(x)),
          ),
          /lease expired/,
        );
        assert.equal((await listing(a)).title, "Fixture product");
      },
    );
    await t.test(
      "preview uses canonical stock, unknown/FBB exclusions and RLS, no outbox side effects",
      async () => {
        const l = await listing(a);
        // A minimal internal stock model. Product availability is the existing authoritative BOM view.
        const comp = randomUUID();
        await role();
        await query(
          "insert into components(id,organization_id,sku,name,safety_stock) values($1,$2,'SYNC-C','Fixture',0)",
          [comp, orgA],
        );
        await query(
          "insert into bom_lines(product_id,component_id,quantity_required) values($1,$2,1)",
          [l.product_id, comp],
        );
        await query("update products set master_reference='MASTER' where id=$1", [l.product_id]);
        await query("update channel_listings set mapping_status='CONFIRMED' where id=$1", [l.id]);
        await role("authenticated", viewer);
        const d = await one(
          "select reason,observed_qty,desired_qty,observed_reference,desired_reference from v_sync_preview where id=$1",
          [l.id],
        );
        assert.deepEqual(d, {
          reason: "DRIFT",
          observed_qty: 9,
          desired_qty: 0,
          observed_reference: "OBS",
          desired_reference: "MASTER",
        });
        assert.equal(
          (
            await one(
              "select reason from v_sync_preview where channel_id=$1 and external_offer_id='offer-2'",
              [a],
            )
          ).reason,
          "FBB",
        );
        assert.equal(
          (await one("select count(*)::int n from v_sync_preview where channel_id=$1", [b])).n,
          0,
        );
        assert.equal((await one("select count(*)::int n from inventory_outbox")).n, 0);
        await role("authenticated", adminA);
        await assert.rejects(
          query("update channel_listings set last_synced_at=now() where id=$1", [l.id]),
          /observations are server managed/,
        );
        await assert.rejects(
          query("update channel_listings set enriched_at=null where id=$1", [l.id]),
          /observations are server managed/,
        );
        await role();
        await query("update channel_listings set bol_stock=null where id=$1", [l.id]);
        await role("authenticated", viewer);
        assert.deepEqual(
          await one("select reason,desired_qty from v_sync_preview where id=$1", [l.id]),
          { reason: "UNKNOWN_REMOTE", desired_qty: null },
        );
        await role();
        await query("update channel_listings set bol_stock=9 where id=$1", [l.id]);
        await query("update products set active=false where id=$1", [l.product_id]);
        await query("update components set active=false where id=$1", [comp]);
        await role("authenticated", viewer);
        assert.equal(
          (await one("select reason from v_sync_preview where id=$1", [l.id])).reason,
          "NO_STOCK_MODEL",
        );
        await role();
        await query("update components set active=true where id=$1", [comp]);
        await query("update products set active=true where id=$1", [l.product_id]);
        const wh = randomUUID();
        await query(
          "insert into warehouses(id,organization_id,code,name) values($1,$2,'SYNC-W','Fixture')",
          [wh, orgA],
        );
        await query(
          "insert into component_stock(component_id,warehouse_id,physical_qty,reserved_qty) values($1,$2,2000,100)",
          [comp, wh],
        );
        await query("update sales_channels set stock_buffer=100,stock_cap=1200 where id=$1", [a]);
        await role("authenticated", viewer);
        assert.equal(
          (await one("select desired_qty from v_sync_preview where id=$1", [l.id])).desired_qty,
          999,
        );
        await role();
        await query("update sales_channels set stock_buffer=100,stock_cap=10 where id=$1", [a]);
        await role("authenticated", viewer);
        assert.equal(
          (await one("select desired_qty from v_sync_preview where id=$1", [l.id])).desired_qty,
          10,
        );
        await role();
        await query(
          "update channel_listings set last_synced_at=now()-interval '25 hours' where id=$1",
          [l.id],
        );
        await role("authenticated", viewer);
        assert.equal(
          (await one("select reason from v_sync_preview where id=$1", [l.id])).reason,
          "STALE_SNAPSHOT",
        );
        await role();
        await query(
          "update channel_listings set last_synced_at=(select last_product_sync_at from sales_channels where id=$2) where id=$1",
          [l.id, a],
        );
        await role("service_role");
      },
    );
    await t.test(
      "empty confirmation bound to job and fresh read; cancellation fences late results",
      async () => {
        j = await enqueue(adminA, a);
        c = await claim(adminA, a, j);
        assert.equal(await commit(adminA, a, j, c, []), "awaiting_confirmation");
        assert.equal((await listing(a)).active, true);
        assert.deepEqual(await claim(adminA, a, j), {
          claimed: false,
          state: "awaiting_confirmation",
        });
        await assert.rejects(rpc("sync_confirm_empty", [viewer, a, j]), /access denied/);
        await rpc("sync_confirm_empty", [adminA, a, j]);
        const next = await claim(adminA, a, j);
        assert.notEqual(next.lease, c.lease);
        await rpc("sync_cancel", [adminA, a, j]);
        await assert.rejects(commit(adminA, a, j, next, []), /lease expired/);
        assert.equal((await listing(a)).active, true);
        assert.equal((await job(j)).state, "cancelled");
        j = await enqueue(adminA, a);
        c = await claim(adminA, a, j);
        assert.equal(await commit(adminA, a, j, c, []), "awaiting_confirmation");
        await rpc("sync_confirm_empty", [adminA, a, j]);
        assert.equal(await commit(adminA, a, j, await claim(adminA, a, j), []), "queued");
        assert.equal((await listing(a)).active, false);
        c = await claim(adminA, a, j);
        assert.deepEqual(await catalogRows(adminA, a, j, c), []);
        assert.equal(await commitCatalog(adminA, a, j, c, []), "succeeded");
      },
    );
    await t.test(
      "31-offer keyset checkpoint survives interruption and records partial enrichment",
      async () => {
        const large = Array.from({ length: 31 }, (_, i) => offer(i + 100));
        j = await enqueue(adminA, a2, randomUUID(), true);
        c = await claim(adminA, a2, j);
        assert.equal(await commit(adminA, a2, j, c, large), "queued");
        c = await claim(adminA, a2, j);
        const rows = await catalogRows(adminA, a2, j, c);
        assert.equal(rows.length, 30);
        assert.equal(
          await commitCatalog(
            adminA,
            a2,
            j,
            c,
            rows.map((x) => rowPayload(x, true)),
          ),
          "queued",
        );
        const saved = await job(j);
        assert.equal(saved.catalog_cursor, rows[29].id);
        assert.equal(saved.catalog_processed, 30);
        const second = await claim(adminA, a2, j);
        const rest = await catalogRows(adminA, a2, j, second);
        assert.equal(rest.length, 1);
        assert.ok(!rows.some((r) => r.id === rest[0].id));
        assert.equal(
          await commitCatalog(
            adminA,
            a2,
            j,
            second,
            rest.map((x) => rowPayload(x, true, false)),
          ),
          "partial",
        );
        assert.equal((await job(j)).catalog_failed, 1);
        const next = await enqueue(adminA, a2);
        assert.equal(
          await commit(adminA, a2, next, await claim(adminA, a2, next), large),
          "queued",
        );
        const retry = await claim(adminA, a2, next);
        const retryRows = await catalogRows(adminA, a2, next, retry);
        assert.equal(retryRows.length, 1);
        assert.equal(retryRows[0].id, rest[0].id);
        assert.equal(
          await commitCatalog(
            adminA,
            a2,
            next,
            retry,
            retryRows.map((x) => rowPayload(x)),
          ),
          "succeeded",
        );
      },
    );
    await t.test(
      "expired lease can be reclaimed; four attempts max; nontransient failures terminal",
      async () => {
        j = await enqueue(adminA, a);
        c = await claim(adminA, a, j);
        await query("update sync_jobs set lease_until=now()-interval '1 second' where id=$1", [j]);
        await query(
          "update sales_channels set bol_import_started_at=now()-interval '31 minutes' where id=$1",
          [a],
        );
        const next = await claim(adminA, a, j);
        assert.notEqual(next.lease, c.lease);
        await assert.rejects(commit(adminA, a, j, c, [offer()]), /lease expired/);
        assert.equal(await fail(adminA, a, j, next, "NETWORK"), "retry_wait");
        for (let i = 3; i <= 4; i++) {
          await query("update sync_jobs set available_at=now()-interval '1 second' where id=$1", [
            j,
          ]);
          const x = await claim(adminA, a, j);
          assert.equal((await job(j)).attempt, i);
          assert.equal(
            await fail(adminA, a, j, x, "UPSTREAM_UNAVAILABLE"),
            i === 4 ? "failed" : "retry_wait",
          );
        }
        assert.deepEqual(await claim(adminA, a, j), { claimed: false, state: "failed" });
        j = await enqueue(adminA, a);
        c = await claim(adminA, a, j);
        assert.equal(await fail(adminA, a, j, c, "AUTHORIZATION"), "failed");
        assert.equal((await job(j)).attempt, 1);
        j = await enqueue(adminA, a);
        c = await claim(adminA, a, j);
        assert.equal(await fail(adminA, a, j, c, "RATE_LIMIT", 86401), "failed");
      },
    );
    await t.test(
      "deactivated account cannot advance but an authorized admin can cancel",
      async () => {
        await query("update sales_channels set active=false where id=$1", [b]);
        await assert.rejects(claim(adminB, b, bjob), /access denied/);
        await assert.rejects(rpc("sync_cancel", [adminA, b, bjob]), /access denied/);
        await rpc("sync_cancel", [adminB, b, bjob]);
        assert.equal((await job(bjob)).state, "cancelled");
        await query("update sales_channels set active=true where id=$1", [b]);
      },
    );
    await t.test(
      "credential rotation fences in-flight results; log is append-only to browser",
      async () => {
        j = await enqueue(adminA, a);
        c = await claim(adminA, a, j);
        await connect(adminA, a, av, "101");
        await assert.rejects(commit(adminA, a, j, c, [offer()]), /credential version/);
        await query("update sync_jobs set lease_until=now()-interval '1 second' where id=$1", [j]);
        assert.deepEqual(await claim(adminA, a, j), { claimed: false, state: "failed" });
        assert.equal((await job(j)).error_code, "CONNECTION_OR_SNAPSHOT_CHANGED");
        await role("authenticated", viewer);
        const events = await query(
          "select state,error_code from sync_job_events where job_id=$1 order by id",
          [j],
        );
        assert.ok(events.rows.some((x) => x.state === "running"));
        assert.equal(events.rows.at(-1).state, "failed");
        assert.equal(
          (await one("select count(*)::int n from sync_job_events where channel_id=$1", [b])).n,
          0,
        );
        await assert.rejects(
          query("delete from sync_job_events where job_id=$1", [j]),
          /permission denied/,
        );
        await role("service_role");
        assert.equal((await one("select count(*)::int n from inventory_outbox")).n, 0);
      },
    );
  } finally {
    await db.close();
  }
});
