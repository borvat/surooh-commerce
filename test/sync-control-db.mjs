// Integration tests: in-process PostgreSQL only, synthetic auth and offers.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const [orgA, orgB, adminA, adminB, viewer, outsider] = Array.from({ length: 6 }, randomUUID);
const id = () => randomUUID();
const offer = (n, extra = {}) => ({
  offerId: "offer-" + n,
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
test("Surooh Control Center: scoped read model and operational metrics", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
      grant usage on schema auth to public;`);
    for (const f of readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
    const q = (sql, params = []) => db.query(sql, params);
    const one = async (sql, params = []) => (await q(sql, params)).rows[0];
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
      await q("select set_config('request.jwt.claim.sub',$1,false)", [u]);
      if (r) await db.exec("set role " + r);
    };
    await q(
      "insert into organizations(id,name,slug,created_at) values($1,'A','control-a','2025-01-01'),($2,'B','control-b','2025-01-02')",
      [orgA, orgB],
    );
    // Same viewer belongs to both organizations, but active scope is the current (oldest) organization only.
    await q(
      "insert into organization_members(organization_id,user_id,role) values($1,$2,'admin'),($1,$3,'viewer'),($4,$3,'admin'),($4,$5,'admin')",
      [orgA, adminA, viewer, orgB, adminB],
    );
    const account = async (org, code) => {
      const ch = id();
      await q(
        "insert into sales_channels(id,organization_id,code,name,provider) values($1,$2,$3,$3,'bol')",
        [ch, org, code],
      );
      return ch;
    };
    const a = await account(orgA, "A-FRESH"),
      unbound = await account(orgA, "A-UNBOUND"),
      empty = await account(orgA, "A-EMPTY"),
      retry = await account(orgA, "A-RETRY"),
      expired = await account(orgA, "A-EXPIRED"),
      failed = await account(orgA, "A-FAILED"),
      partial = await account(orgA, "A-PARTIAL"),
      disabled = await account(orgA, "A-DISABLED"),
      demo = await account(orgA, "A-DEMO"),
      stale = await account(orgA, "A-STALE"),
      b = await account(orgB, "B-PRIVATE");
    for (let i = 0; i < 17; i++) await account(orgA, `A-OTHER-${String(i).padStart(2, "0")}`);
    await q("update sales_channels set is_demo=true where id=$1", [demo]);
    const connect = (actor, ch, rid) =>
      rpc("bol_store_connection", [
        actor,
        ch,
        null,
        JSON.stringify({ retailerId: rid, displayName: "Fixture " + rid }),
        "fake-client",
        "fake-ciphertext",
        "fake-iv",
      ]);
    const enqueue = (actor, ch) => rpc("sync_enqueue", [actor, ch, id(), false]);
    const claim = (actor, ch, j) => rpc("sync_claim", [actor, ch, j]);
    const snap = (actor, ch, j, c, rows, inv = null) =>
      rpc("sync_commit_snapshot", [
        actor,
        ch,
        j,
        c.lease,
        JSON.stringify({ retailerId: c.retailer, displayName: "Fixture " + c.retailer }),
        JSON.stringify(rows),
        inv === null ? null : JSON.stringify(inv),
      ]);
    const fail = (actor, ch, j, c, code, after = 0) =>
      rpc("sync_fail", [actor, ch, j, c.lease, code, after]);
    const catalog = async (actor, ch, j, ok = true) => {
      const c = await claim(actor, ch, j);
      const rows = await rpc("sync_catalog_rows", [actor, ch, j, c.lease]);
      const payload = rows.map((r) => ({
        id: r.id,
        ean: r.external_ean,
        snapshotAt: r.last_synced_at,
        force: false,
        ok,
        title: "Fixture product",
        colour: null,
        pack: null,
        contents: null,
        imageUrl: null,
        bolProductId: r.bol_product_id,
      }));
      return rpc("sync_commit_catalog", [actor, ch, j, c.lease, JSON.stringify(payload)]);
    };
    const snapshot = async (actor, ch, rows, inv = null, ok = true) => {
      const j = await enqueue(actor, ch);
      const c = await claim(actor, ch, j);
      assert.equal(await snap(actor, ch, j, c, rows, inv), "queued");
      assert.equal(await catalog(actor, ch, j, ok), ok ? "succeeded" : "partial");
      return j;
    };
    await role("service_role");
    for (const [ch, rid] of [
      [a, "101"],
      [unbound, "102"],
      [empty, "103"],
      [retry, "104"],
      [expired, "105"],
      [failed, "106"],
      [partial, "107"],
      [disabled, "108"],
      [stale, "109"],
    ])
      await connect(adminA, ch, rid);
    await connect(adminB, b, "201");
    const inv = [
      { bsku: "1", ean: offer(1).ean, regularStock: 20, gradedStock: 0, title: "Fixture" },
    ];
    const aj = await snapshot(
      adminA,
      a,
      [
        offer(1),
        offer(2, { stock: 0, reference: "MASTER" }),
        offer(3, { stock: null }),
        offer(4, { fulfilmentMethod: "FBB" }),
        offer(5),
        offer(6),
      ],
      inv,
    );
    await snapshot(adminA, unbound, [offer(7), offer(8, { fulfilmentMethod: "FBB" })], inv);
    await snapshot(adminA, partial, [offer(9)], null, false);
    await snapshot(adminA, stale, [offer(10)]);
    const bj = await snapshot(adminB, b, [offer(11)]);
    const ej = await enqueue(adminA, empty);
    assert.equal(
      await snap(adminA, empty, ej, await claim(adminA, empty, ej), []),
      "awaiting_confirmation",
    );
    const rj = await enqueue(adminA, retry);
    assert.equal(
      await fail(adminA, retry, rj, await claim(adminA, retry, rj), "RATE_LIMIT", 90),
      "retry_wait",
    );
    const xj = await enqueue(adminA, expired);
    await claim(adminA, expired, xj);
    const fj = await enqueue(adminA, failed);
    assert.equal(
      await fail(adminA, failed, fj, await claim(adminA, failed, fj), "AUTHORIZATION"),
      "failed",
    );
    const dj = await enqueue(adminA, disabled);
    await role();
    await q("update channel_credentials set bound_retailer_id=null where channel_id=$1", [unbound]);
    await q("update sync_jobs set available_at=now()-interval '1 second' where id=$1", [rj]);
    await q("update sync_jobs set lease_until=now()-interval '1 second' where id=$1", [xj]);
    await q("update sales_channels set active=false where id=$1", [disabled]);
    await q(
      "update sales_channels set last_product_sync_at=now()-interval '25 hours' where id=$1",
      [stale],
    );
    const pid = (
      await one("select product_id from channel_listings where channel_id=$1 limit 1", [a])
    ).product_id;
    const comp = id();
    await q(
      "insert into components(id,organization_id,sku,name,safety_stock) values($1,$2,'CONTROL-C','Fixture',0)",
      [comp, orgA],
    );
    await q("insert into bom_lines(product_id,component_id,quantity_required) values($1,$2,1)", [
      pid,
      comp,
    ]);
    await q("update products set master_reference='MASTER' where id=$1", [pid]);
    await q(
      "update channel_listings set mapping_status='CONFIRMED' where channel_id=$1 and external_offer_id in ('offer-1','offer-2','offer-3','offer-6')",
      [a],
    );
    await q(
      "update channel_listings set active=false where channel_id=$1 and external_offer_id='offer-6'",
      [a],
    );
    const overview = (filter = "ALL", search = "", page = 0) =>
      rpc("sync_control_overview", [filter, search, page]);
    const jobs = (ch = null, filter = "ALL", search = "", page = 0) =>
      rpc("sync_control_jobs", [ch, filter, search, page]);
    const drift = (ch = null, filter = "ALL", search = "", page = 0) =>
      rpc("sync_control_drift", [ch, filter, search, page]);
    const accountRow = async (ch) =>
      await one("select * from v_sync_control_accounts where id=$1", [ch]);
    await t.test(
      "whole-org counts are not capped by pagination or search, role is current org only",
      async () => {
        await role("authenticated", viewer);
        const result = await overview();
        assert.equal(result.count, 27);
        assert.equal(result.rows.length, 15);
        assert.equal(result.summary.accounts, 25);
        assert.equal(result.summary.verified, 7); // nine bound, one disabled and one unbound
        assert.equal(result.summary.active_jobs, 4);
        assert.equal(result.summary.drift, 1);
        assert.equal(result.summary.matched, 1);
        assert.equal(result.summary.fbb_excluded, 2);
        assert.equal(result.alerts.length, 5);
        assert.ok(result.rows.every((r) => r.organization_id === orgA && !r.can_manage));
        const next = await overview("ALL", "", 1);
        assert.equal(next.rows.length, 12);
        assert.ok(!next.rows.some((r) => result.rows.some((s) => s.id === r.id)));
        const search = await overview("ALL", "a-fresh");
        assert.equal(search.count, 1);
        assert.equal(search.rows[0].id, a);
        assert.deepEqual(search.summary, result.summary);
        assert.equal((await overview("ALL", "B-PRIVATE")).count, 0);
        assert.equal((await overview("INACTIVE")).count, 2);
        assert.equal((await overview("ACTIVE")).count, 4);
        assert.equal(await accountRow(b), undefined);
        const connections = await q("select * from sync_control_connections()");
        assert.deepEqual(Object.keys(connections.rows[0]).sort(), ["channel_id", "verified"]);
        assert.ok(!connections.rows.some((r) => r.channel_id === b));
      },
    );
    await t.test(
      "operational state prioritizes expired lease, retry due, confirmation and pending disabled",
      async () => {
        await role("authenticated", adminA);
        for (const [ch, health] of [
          [a, "DRIFT"],
          [unbound, "UNVERIFIED"],
          [empty, "CONFIRM_EMPTY"],
          [retry, "RETRY_READY"],
          [expired, "LEASE_EXPIRED"],
          [failed, "FAILED"],
          [partial, "PARTIAL"],
          [disabled, "DISABLED_PENDING"],
          [demo, "DEMO"],
          [stale, "STALE_DATA"],
        ]) {
          const r = await accountRow(ch);
          assert.equal(r.health, health);
          assert.equal(r.can_manage, true);
        }
        const f = await accountRow(a);
        assert.equal(f.freshness, "fresh");
        assert.equal(f.offers, 5);
        assert.equal(f.drift, 1);
        assert.equal(f.matched, 1);
        assert.equal(f.review, 2);
        assert.equal(f.fbb_excluded, 1);
        assert.equal((await accountRow(stale)).freshness, "stale");
        assert.equal((await accountRow(unbound)).verified, false);
        assert.equal((await accountRow(unbound)).fbb_excluded, 1);
        const attention = await overview("ATTENTION", "a-empty");
        assert.equal(attention.count, 1);
        assert.equal(attention.rows[0].health, "CONFIRM_EMPTY");
      },
    );
    await t.test(
      "jobs scoped, search and state filters; exact historical results without secrets",
      async () => {
        await role("authenticated", viewer);
        const p = await jobs(null, "ACTIVE");
        assert.equal(p.count, 4);
        assert.deepEqual(new Set(p.rows.map((r) => r.id)), new Set([ej, rj, xj, dj]));
        const alerts = await jobs(null, "ATTENTION");
        assert.equal(alerts.count, 5); // partial, failed, empty, lease expired, retry due
        const exact = await jobs(a, "ALL", aj);
        assert.equal(exact.count, 1);
        assert.equal(exact.rows[0].id, aj);
        assert.equal(exact.rows[0].imported, 6);
        assert.equal(exact.rows[0].state, "succeeded");
        for (const key of [
          "lease_token",
          "credential_version",
          "retailer_id",
          "snapshot_result",
          "catalog_cursor",
          "request_id",
        ])
          assert.ok(!(key in exact.rows[0]));
        assert.equal((await jobs(b)).count, 0);
        assert.equal((await jobs(null, "ALL", "B-PRIVATE")).count, 0);
        assert.ok(!(await jobs()).rows.some((r) => r.id === bj));
      },
    );
    await t.test(
      "drift view preserves zero vs unknown, excludes FBB and inactive, rebinding fails closed",
      async () => {
        await role("authenticated", viewer);
        const all = await drift(a);
        assert.equal(all.count, 5);
        const change = await drift(a, "DRIFT");
        assert.equal(change.count, 1);
        assert.equal(change.rows[0].external_offer_id, "offer-1");
        assert.equal(change.rows[0].desired_qty, 0);
        const matched = await drift(a, "MATCHED");
        assert.equal(matched.rows[0].observed_qty, 0);
        const review = await drift(a, "REVIEW");
        assert.equal(review.count, 2);
        const unknown = await drift(a, "UNKNOWN_REMOTE");
        assert.equal(unknown.rows[0].observed_qty, null);
        assert.equal(unknown.rows[0].desired_qty, null);
        const fbb = await drift(a, "FBB");
        assert.equal(fbb.count, 1);
        assert.equal(fbb.rows[0].desired_qty, null);
        assert.equal((await drift(a, "ALL", "offer-6")).count, 0);
        const u = await drift(unbound, "REVIEW");
        assert.equal(u.count, 1);
        assert.equal(u.rows[0].reason, "ACCOUNT_UNVERIFIED");
        assert.equal(u.rows[0].desired_qty, null);
        assert.equal((await drift(unbound, "FBB")).count, 1);
        assert.equal((await drift(b)).count, 0);
        assert.equal((await drift(disabled)).count, 0);
        const totals = await drift();
        assert.equal(totals.count, (await overview()).summary.offers);
        assert.equal((await drift(null, "ALL", "08912345678901")).count, totals.count);
      },
    );
    await t.test(
      "unauthenticated and out-of-scope requests are denied; filters bounded; read paths do not write",
      async () => {
        await role("authenticated", viewer);
        await assert.rejects(overview("INVALID"), /Invalid control center filter/);
        await assert.rejects(overview("ALL", "", -1), /Invalid control center filter/);
        await assert.rejects(jobs(null, "ALL", "x".repeat(101)), /Invalid job filter/);
        await assert.rejects(drift(null, "BAD"), /Invalid drift filter/);
        await assert.rejects(
          q("select secret_ciphertext from channel_credentials"),
          /permission denied/,
        );
        await assert.rejects(q("select lease_token from sync_jobs"), /permission denied/);
        await assert.rejects(
          q("update v_sync_control_accounts set health='HEALTHY'"),
          /cannot update|permission denied/,
        );
        await assert.rejects(rpc("sync_cancel", [viewer, a, aj]), /permission denied/);
        await role("authenticated", outsider);
        assert.equal((await overview()).summary.accounts, 0);
        assert.equal((await jobs()).count, 0);
        assert.equal((await drift()).count, 0);
        await role("authenticated", adminB);
        const other = await overview();
        assert.equal(other.count, 1);
        assert.equal(other.rows[0].id, b);
        assert.equal(other.rows[0].can_manage, true);
        assert.equal((await jobs(a)).count, 0);
        await role("anon");
        await assert.rejects(overview(), /permission denied/);
        await assert.rejects(jobs(), /permission denied/);
        await assert.rejects(drift(), /permission denied/);
        await role();
        assert.equal((await one("select count(*)::int n from inventory_outbox")).n, 0);
        assert.equal(
          (await one("select state from sync_jobs where id=$1", [rj])).state,
          "retry_wait",
        );
        assert.equal((await one("select state from sync_jobs where id=$1", [dj])).state, "queued");
      },
    );
  } finally {
    await db.close();
  }
});
