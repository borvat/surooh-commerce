// Real PostgreSQL semantics (PGlite/WASM), isolated in-memory DB. Never points to Supabase/live Bol.
// Apply every checked-in migration, using minimal local auth.uid()/auth.jwt() shims.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const orgA = "10000000-0000-4000-8000-000000000001",
  orgB = "10000000-0000-4000-8000-000000000002";
const adminA = "20000000-0000-4000-8000-000000000001",
  adminB = "20000000-0000-4000-8000-000000000002",
  viewer = "20000000-0000-4000-8000-000000000003";
const a = "30000000-0000-4000-8000-000000000001",
  a2 = "30000000-0000-4000-8000-000000000002",
  b = "30000000-0000-4000-8000-000000000003",
  demo = "30000000-0000-4000-8000-000000000004";
const offer = {
  offerId: "A-one",
  ean: "08912345678901",
  title: null,
  reference: "R-A",
  modifiedAt: "2026-12-12T08:00:00Z",
  stock: 9,
  correctedStock: 7,
  fulfilmentMethod: "FBR",
  forSale: true,
  countries: ["NL", "BE"],
  onHoldByRetailer: false,
  managedByRetailer: false,
  countryAvailabilities: [
    { countryCode: "NL", forSale: true },
    { countryCode: "BE", forSale: false },
  ],
  unitPrice: 12.99,
  bundlePrices: [
    { quantity: 1, unitPrice: 12.99 },
    { quantity: 2, unitPrice: 11.99 },
  ],
  condition: "NEW",
  conditionDetails: { category: "NEW" },
  bolProductId: "9200000066291279",
};
const info = (id) => ({ retailerId: id, displayName: "Test retailer " + id });

test("Bol v11: database migration, tenant isolation, connection, atomic snapshot and catalog", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
      grant usage on schema auth to public;`);
    const files = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const f of files) await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
    await db.query("insert into organizations(id,name,slug) values ($1,$2,$3),($4,$5,$6)", [
      orgA,
      "Fixture A",
      "test-a",
      orgB,
      "Fixture B",
      "test-b",
    ]);
    await db.query(
      "insert into organization_members(organization_id,user_id,role) values($1,$2,'admin'),($3,$4,'admin'),($1,$5,'viewer')",
      [orgA, adminA, orgB, adminB, viewer],
    );
    for (const [id, org, code] of [
      [a, orgA, "A1"],
      [a2, orgA, "A2"],
      [b, orgB, "B1"],
      [demo, orgA, "DEMO"],
    ])
      await db.query(
        "insert into sales_channels(id,organization_id,code,name,provider) values($1,$2,$3,$3,'bol')",
        [id, org, code],
      );
    const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
    const role = async (r, uid = "") => {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
      if (r) await db.exec("set role " + r);
    };
    const rpc = async (name, args) => {
      const p = args.map((_, i) => "$" + (i + 1)).join(",");
      return (await one("select public." + name + "(" + p + ") as value", args)).value;
    };
    const store = (actor, ch, version, id) =>
      rpc("bol_store_connection", [
        actor,
        ch,
        version,
        JSON.stringify(info(id)),
        "fake-client",
        "fake-ciphertext",
        "fake-iv",
      ]);
    const begin = (actor, ch, version, id) => rpc("bol_begin_import", [actor, ch, version, id]);
    const apply = (actor, ch, version, id, run, rows, inventory = null, empty = false) =>
      rpc("bol_apply_snapshot", [
        actor,
        ch,
        version,
        id,
        run,
        JSON.stringify(info(id)),
        JSON.stringify(rows),
        inventory === null ? null : JSON.stringify(inventory),
        empty,
      ]);
    const listing = (ch, id) =>
      one("select * from channel_listings where channel_id=$1 and external_offer_id=$2", [ch, id]);
    let av, a2v, bv, run;
    await t.test(
      "service-only RPCs, explicit actor and admin checks; verified merchant binding",
      async () => {
        await role("authenticated", adminA);
        await assert.rejects(store(adminA, a, null, "101"), /permission denied/);
        await assert.rejects(rpc("upsert_bol_offers", [a, "[]", true]), /permission denied/);
        await role("service_role");
        await assert.rejects(store(adminA, b, null, "901"), /access denied/);
        await assert.rejects(store(viewer, a, null, "101"), /access denied/);
        av = await store(adminA, a, null, "101");
        a2v = await store(adminA, a2, null, "102");
        bv = await store(adminB, b, null, "201");
        await assert.rejects(store(adminA, a, av, "999"), /Different Bol retailer/);
        await assert.rejects(store(adminA, a2, a2v, "101"), /Different Bol retailer/);
        await assert.rejects(store(adminA, demo, null, "101"), /already connected/);
        assert.equal(
          (await one("select credential_version from channel_credentials where channel_id=$1", [a]))
            .credential_version,
          av,
        );
      },
    );
    await t.test(
      "same EAN/offer IDs across channels remain scoped and products across orgs distinct",
      async () => {
        const r1 = await begin(adminA, a, av, "101");
        const x = await apply(adminA, a, av, "101", r1, [
          offer,
          { ...offer, offerId: "A-two", unitPrice: 14.99 },
        ]);
        assert.equal(x.imported, 2);
        await apply(adminA, a2, a2v, "102", await begin(adminA, a2, a2v, "102"), [
          { ...offer, unitPrice: 22.99 },
        ]);
        await apply(adminB, b, bv, "201", await begin(adminB, b, bv, "201"), [
          { ...offer, unitPrice: 33.99 },
        ]);
        assert.equal((await listing(a, "A-one")).unit_price, "12.99");
        assert.equal((await listing(a2, "A-one")).unit_price, "22.99");
        assert.equal((await listing(b, "A-one")).unit_price, "33.99");
        assert.equal(
          (await listing(a, "A-one")).product_id,
          (await listing(a2, "A-one")).product_id,
        );
        assert.notEqual(
          (await listing(a, "A-one")).product_id,
          (await listing(b, "A-one")).product_id,
        );
        assert.equal((await listing(a, "A-one")).mapping_status, "SUGGESTED");
      },
    );
    await t.test(
      "RLS, foreign channel rejection, protected source metadata, no credential read",
      async () => {
        await role("authenticated", adminA);
        assert.equal(
          (await db.query("select * from channel_listings where channel_id=$1", [b])).rows.length,
          0,
        );
        await assert.rejects(
          db.query("select * from channel_credentials"),
          /permission denied|row-level security/,
        );
        await assert.rejects(
          db.query("update channel_listings set channel_id=$1 where channel_id=$2", [b, a]),
          /immutable|foreign key|policy/,
        );
        await assert.rejects(
          db.query("update sales_channels set retailer_id='999' where id=$1", [a]),
          /server managed/,
        );
        await assert.rejects(
          db.query("update channel_listings set unit_price=999 where channel_id=$1", [a]),
          /server managed/,
        );
        await assert.rejects(
          db.query(
            "insert into channel_listings(channel_id,external_offer_id) values($1,'injected')",
            [a],
          ),
          /verified Bol import/,
        );
        await role("service_role");
        await assert.rejects(begin(adminA, b, bv, "201"), /access denied/);
        await assert.rejects(begin(adminA, a, av, "999"), /identity/);
        await assert.rejects(
          rpc("bol_apply_demo", [adminA, a, JSON.stringify([offer])]),
          /Demo data/,
        );
      },
    );
    await t.test(
      "price refresh, idempotency, removed offers, null stock, unrelated account unchanged",
      async () => {
        const prev = await listing(a, "A-one");
        await db.query("update channel_listings set enriched_at=now() where id=$1", [prev.id]);
        const before = (
          await one("select count(*)::int n from products where organization_id=$1", [orgA])
        ).n;
        const x = await apply(adminA, a, av, "101", await begin(adminA, a, av, "101"), [
          { ...offer, unitPrice: 24.99, stock: null, correctedStock: null },
        ]);
        assert.equal(x.deactivated, 1);
        const row = await listing(a, "A-one");
        assert.equal(row.unit_price, "24.99");
        assert.equal(row.bol_stock, null);
        assert.equal(row.bol_corrected_stock, null);
        assert.equal((await listing(a, "A-two")).active, false);
        assert.equal((await listing(a2, "A-one")).active, true);
        await apply(adminA, a, av, "101", await begin(adminA, a, av, "101"), [
          { ...offer, unitPrice: 24.99, stock: null, correctedStock: null },
        ]);
        assert.equal(
          (await one("select count(*)::int n from products where organization_id=$1", [orgA])).n,
          before,
        );
        assert.equal((await listing(a, "A-one")).id, prev.id);
      },
    );
    await t.test(
      "concurrent leases, stale run, empty guard and failure keeps previous state",
      async () => {
        run = await begin(adminA, a, av, "101");
        await assert.rejects(begin(adminA, a, av, "101"), /already running/);
        await assert.rejects(apply(adminA, a, av, "101", run, []), /Empty offers/);
        assert.equal((await listing(a, "A-one")).active, true);
        await rpc("bol_fail_import", [adminA, a, run, "fixture fail"]);
        const replacement = await begin(adminA, a, av, "101");
        await assert.rejects(apply(adminA, a, av, "101", run, [offer]), /lease/);
        await apply(adminA, a, av, "101", replacement, [offer]);
        await assert.rejects(apply(adminA, a, av, "101", replacement, [offer]), /lease/);
      },
    );
    await t.test(
      "FBR→FBB supersedes stale outbox; FBB stored separately; no internal stock change",
      async () => {
        const l = await listing(a, "A-one");
        await db.query(
          "update channel_listings set mapping_status='CONFIRMED', desired_publish_qty=8 where id=$1",
          [l.id],
        );
        await db.query(
          "insert into inventory_outbox(organization_id,channel_id,listing_id,desired_qty,payload,payload_hash,idempotency_key) values($1,$2,$3,8,'{}','fixture','fixture-a')",
          [orgA, a, l.id],
        );
        const old = (
          await one("select coalesce(sum(physical_qty),0)::text qty from component_stock")
        ).qty;
        const fbb = { ...offer, fulfilmentMethod: "FBB", stock: 3, correctedStock: 2 };
        const stock = [
          { bsku: "11001", ean: offer.ean, regularStock: 33, gradedStock: 2, title: "Fixture" },
        ];
        const r = await begin(adminA, a, av, "101");
        await assert.rejects(
          apply(adminA, a, av, "101", r, [fbb], null),
          /FBB inventory snapshot required/,
        );
        // SQL must roll back all preceding listing changes when an inventory insert fails.
        await assert.rejects(
          apply(adminA, a, av, "101", r, [fbb], [{ ...stock[0], regularStock: -1 }]),
          /check constraint/,
        );
        assert.equal((await listing(a, "A-one")).fulfillment_method, "FBR");
        assert.equal(
          (await one("select status from inventory_outbox where idempotency_key='fixture-a'"))
            .status,
          "queued",
        );
        const result = await apply(adminA, a, av, "101", r, [fbb], stock);
        assert.equal(result.fbb_items, 1);
        assert.equal((await listing(a, "A-one")).inventory_owner, "BOL");
        assert.equal((await listing(a, "A-one")).desired_publish_qty, null);
        assert.equal(
          (await one("select status from inventory_outbox where idempotency_key='fixture-a'"))
            .status,
          "superseded",
        );
        assert.equal(
          (await one("select regular_stock from bol_fbb_inventory where channel_id=$1", [a]))
            .regular_stock,
          33,
        );
        assert.equal(
          (await one("select coalesce(sum(physical_qty),0)::text qty from component_stock")).qty,
          old,
        );
        await role("authenticated", adminB);
        assert.equal(
          (await db.query("select * from bol_fbb_inventory where channel_id=$1", [a])).rows.length,
          0,
        );
        await role("service_role");
      },
    );
    await t.test(
      "catalog failure stays pending; manual names preserved; empty confirmed only same channel",
      async () => {
        const l = await listing(a, "A-one");
        await db.query("update products set name='Manual name', name_overridden=true where id=$1", [
          l.product_id,
        ]);
        const snapshotAt = l.last_synced_at;
        const catalog = (rows) =>
          rpc("bol_apply_catalog_batch", [adminA, a, av, "101", JSON.stringify(rows)]);
        let x = await catalog([{ id: l.id, ean: l.external_ean, snapshotAt, ok: false }]);
        assert.equal(x.failed, 1);
        assert.equal((await listing(a, "A-one")).enriched_at, null);
        x = await catalog([
          {
            id: l.id,
            ean: l.external_ean,
            snapshotAt,
            ok: true,
            title: "Remote name",
            pack: 4,
            colour: "Blue",
            force: true,
          },
        ]);
        assert.equal(x.processed, 1);
        assert.equal(
          (await one("select name from products where id=$1", [l.product_id])).name,
          "Manual name",
        );
        assert.equal((await listing(a, "A-one")).bol_pack, 4);
        assert.equal((await listing(a, "A-one")).unit_price, "12.99");
        await apply(adminA, a, av, "101", await begin(adminA, a, av, "101"), [], null, true);
        assert.equal((await listing(a, "A-one")).active, false);
        assert.equal((await listing(a2, "A-one")).active, true);
        x = await catalog([
          { id: l.id, ean: l.external_ean, snapshotAt, ok: true, title: "Late response" },
        ]);
        assert.equal(x.stale, 1);
      },
    );
    await t.test(
      "credential rotation invalidates outstanding lease and old credential version",
      async () => {
        const old = await begin(adminA, a2, a2v, "102");
        const renewed = await store(adminA, a2, a2v, "102");
        await assert.rejects(
          apply(adminA, a2, a2v, "102", old, [offer]),
          /identity or credential version/,
        );
        assert.notEqual(renewed, a2v);
        await assert.rejects(store(adminA, a2, a2v, "102"), /Credentials changed/);
      },
    );
  } finally {
    await db.close();
  }
});
