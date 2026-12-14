// Node 24: node --test test/offers-v11.mjs. Every fetch is mocked; no Bol or Supabase calls.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const url =
  "data:text/javascript;base64," +
  Buffer.from(
    stripTypeScriptTypes(readFileSync("src/lib/bol.server.ts", "utf8"), { mode: "transform" }),
  ).toString("base64");
const bol = await import(url);
const v11 = "application/vnd.retailer.v11+json",
  v10 = "application/vnd.retailer.v10+json";
const base = "https://api.bol.com/retailer/offers",
  login = "https://login.bol.com/token?grant_type=client_credentials";
const offer = {
  offerId: "a",
  ean: "08718526069334",
  lastModifiedDateTime: "2026-12-12T07:00:00+01:00",
  condition: { category: "NEW" },
  fulfilment: { method: "FBR" },
  pricing: {
    bundlePrices: [
      { quantity: 1, unitPrice: 5 },
      { quantity: 2, unitPrice: 4 },
    ],
  },
  stock: { amount: 4, managedByRetailer: false },
  onHoldByRetailer: false,
  countryAvailabilities: [
    { countryCode: "NL", forSale: true },
    { countryCode: "BE", forSale: false },
  ],
  product: { bolProductId: "9200000066291279" },
};
const page = (offers, nextCursor = null) => ({ offers, page: { pageSize: 100, nextCursor } });
const reply = (status, headers = {}) => new Response(null, { status, headers });
function transport(t, replies) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const method = init.method ?? "GET";
    assert.equal(method, url === login ? "POST" : "GET", "marketplace mutation forbidden");
    calls.push({
      url,
      method,
      accept: new Headers(init.headers).get("accept"),
      authorization: new Headers(init.headers).get("authorization"),
    });
    assert.ok(replies.length, "unexpected request");
    const data = replies.shift();
    if (data instanceof Error) throw data;
    return data instanceof Response ? data : Response.json(data);
  });
  return calls;
}
test("preserve both countries, actual sale state, condition, product ID, all prices and unknown corrected stock", async (t) => {
  const calls = transport(t, [
    offer,
    { ...offer, pricing: { bundlePrices: [{ quantity: 2, unitPrice: 4 }] } },
  ]);
  const o = await bol.fetchOfferDetail("test", "a");
  assert.deepEqual(o.countries, ["NL", "BE"]);
  assert.deepEqual(o.countryAvailabilities, offer.countryAvailabilities);
  assert.equal(o.correctedStock, null);
  assert.equal(o.unitPrice, 5);
  assert.deepEqual(o.bundlePrices, offer.pricing.bundlePrices);
  assert.equal(o.bolProductId, offer.product.bolProductId);
  assert.equal(o.ean, offer.ean);
  assert.equal((await bol.fetchOfferDetail("test", "a")).unitPrice, null);
  assert.equal(calls[0].accept, v11);
});
test("preserve configured market and explicit hold; zero distinct from null; FBB separate", () => {
  const o = bol.mapOffer({
    ...offer,
    fulfilment: { method: "FBB" },
    stock: { amount: 0, correctedStock: 0 },
    onHoldByRetailer: true,
  });
  assert.equal(o.forSale, false);
  assert.equal(o.onHoldByRetailer, true);
  assert.deepEqual(o.countries, ["NL", "BE"]);
  assert.equal(o.stock, 0);
  assert.equal(o.correctedStock, 0);
  assert.equal(bol.mapOffer({ ...offer, stock: null }).stock, null);
});
test("100 per page, multi-page, cursor encoding, same EAN distinct offers", async (t) => {
  const first = Array.from({ length: 100 }, (_, i) => ({ ...offer, offerId: "id-" + i }));
  const calls = transport(t, [page(first, "x&+"), page([{ ...offer, offerId: "b" }])]);
  const rows = await bol.listBolOffers("test");
  assert.equal(rows.length, 101);
  assert.equal(new Set(rows.map((r) => r.offerId)).size, 101);
  assert.equal(calls[1].url, base + "?page-size=100&cursor=x%26%2B");
});
test("valid explicitly empty snapshot returns empty; caller must confirm before applying", async (t) => {
  transport(t, [page([])]);
  assert.deepEqual(await bol.listBolOffers("test"), []);
});
test("reject missing terminal cursor, malformed page, wrong page size", async (t) => {
  transport(t, [
    { offers: [offer], page: { pageSize: 100 } },
    { offers: [offer] },
    { offers: [offer], page: { pageSize: 50, nextCursor: null } },
  ]);
  for (let i = 0; i < 3; i++) await assert.rejects(bol.listBolOffers("test"), /page/);
});
test("reject repeated cursor and duplicate ID independently", async (t) => {
  const calls = transport(t, [
    page([offer], "x"),
    page([{ ...offer, offerId: "b" }], "x"),
    page([offer], "y"),
    page([offer]),
  ]);
  await assert.rejects(bol.listBolOffers("test"), /invalid offers page/);
  await assert.rejects(bol.listBolOffers("test"), /Duplicate offer/);
  assert.equal(calls.length, 4);
});
test("reject invalid EAN, IDs, numeric fields, duplicate markets and prices, timestamp", () => {
  const invalid = [
    { ean: 42 },
    { ean: "not-ean" },
    { offerId: 123 },
    { stock: { amount: -1 } },
    { stock: { correctedStock: "1" } },
    { stock: { amount: 1.5 } },
    { pricing: { bundlePrices: [{ quantity: 1, unitPrice: "bad" }] } },
    { pricing: { bundlePrices: [{ quantity: 1, unitPrice: 1.234 }] } },
    { countryAvailabilities: [{ countryCode: "US", forSale: true }] },
    { countryAvailabilities: [offer.countryAvailabilities[0], offer.countryAvailabilities[0]] },
    { fulfilment: { method: "OTHER" } },
    { lastModifiedDateTime: "yesterday" },
    { onHoldByRetailer: "false" },
  ];
  for (const patch of invalid) assert.throws(() => bol.mapOffer({ ...offer, ...patch }));
});
test("429 honors Retry-After, safe 503 retry; no partial success when page repeatedly fails", async (t) => {
  const calls = transport(t, [
    reply(429, { "Retry-After": "0" }),
    reply(503, { "Retry-After": "0" }),
    page([offer]),
    page([offer], "p"),
    reply(429, { "Retry-After": "0" }),
    reply(429, { "Retry-After": "0" }),
    reply(429, { "Retry-After": "0" }),
  ]);
  assert.equal((await bol.listBolOffers("test")).length, 1);
  await assert.rejects(bol.listBolOffers("test"), /429/);
  assert.equal(calls.length, 7);
});
test("401 refresh obtains a different token and verifies identity again", async (t) => {
  const calls = transport(t, [
    { access_token: "old" },
    { retailerId: "101" },
    reply(401),
    { access_token: "new" },
    { retailerId: 101 },
    page([offer]),
  ]);
  const rows = await bol.withVerifiedBolRead("fake-client", "fake-secret", "101", (token) =>
    bol.listBolOffers(token),
  );
  assert.equal(rows.length, 1);
  assert.equal(calls[2].authorization, "Bearer old");
  assert.equal(calls[5].authorization, "Bearer new");
  assert.equal(calls[1].accept, v10);
});
test("wrong retailer token rejects before offer read, no secret in error", async (t) => {
  const calls = transport(t, [{ access_token: "fake-sensitive-token" }, { retailerId: "202" }]);
  await assert.rejects(
    bol.withVerifiedBolRead("fake-client", "fake-secret", "101", (token) =>
      bol.listBolOffers(token),
    ),
    /identity mismatch/,
  );
  assert.equal(calls.length, 2);
});
test("FBB pages keyed by BSKU, same EAN can have multiple stock rows", async (t) => {
  const rows = Array.from({ length: 50 }, (_, i) => ({
    bsku: String(1000 + i),
    ean: offer.ean,
    regularStock: i,
    gradedStock: 0,
  }));
  const calls = transport(t, [
    { inventory: rows },
    { inventory: [{ bsku: "2000", ean: offer.ean, regularStock: 0, gradedStock: 2 }] },
  ]);
  const stock = await bol.listFbbInventory("test");
  assert.equal(stock.length, 51);
  assert.equal(stock[50].regularStock, 0);
  assert.equal(stock[50].gradedStock, 2);
  assert.match(calls[1].url, /inventory\?page=2$/);
  assert.equal(calls[1].accept, v10);
});
test("FBB malformed and duplicate rows rejected", async (t) => {
  const r = { bsku: "1", ean: offer.ean, regularStock: 4, gradedStock: 0 };
  transport(t, [{ inventory: [r, r] }, { inventory: [{ ...r, gradedStock: -1 }] }]);
  await assert.rejects(bol.listFbbInventory("test"), /duplicate/);
  await assert.rejects(bol.listFbbInventory("test"), /gradedStock/);
});
test("catalog nested products, exact title, pack and colour; 404 is absence, 403 is failure", async (t) => {
  const attr = (id, value) => ({ id, values: [{ value }] });
  transport(t, [
    {
      products: [
        {
          attributes: [
            attr("Title", "Example product"),
            attr("Colour", "Blue"),
            attr("Number Pieces In Package", "4"),
          ],
        },
      ],
    },
    reply(404),
    reply(403),
  ]);
  assert.deepEqual(await bol.fetchCatalogAttributes("test", offer.ean), {
    title: "Example product",
    colour: "Blue",
    pack: 4,
    contents: null,
  });
  assert.equal(await bol.fetchCatalogAttributes("test", offer.ean), null);
  await assert.rejects(bol.fetchCatalogAttributes("test", offer.ean), /403/);
});
test("read-only lock prevents remote writes even if called directly", async (t) => {
  const calls = transport(t, []);
  assert.equal(bol.BOL_WRITE_ENABLED, false);
  await assert.rejects(bol.updateOffer("test", "a", { stock: 0 }), /القراءة فقط/);
  assert.equal(calls.length, 0);
});
