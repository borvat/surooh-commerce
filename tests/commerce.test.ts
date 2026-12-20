import { attachShipping, orderFilter } from "../src/lib/order-view";
import { describe, expect, test } from "bun:test";
import { amsterdamDayStart, pastDeadline } from "../src/lib/home-bol-orders";
import {
  catalogIndex,
  salesIndex,
  dailySnapshot,
  totalKnown,
  delta,
  type Mother,
  type Offer,
  type RecordRow,
  type Price,
  type Part,
} from "../src/lib/commerce";

const product = (id: string) =>
  ({
    id,
    organization_id: "co",
    sku: "P-" + id,
    name: "Product " + id,
    status: "active",
    kind: "standard",
    purchase_price_cents: 100,
    commission_cents: 50,
    shipping_cents: 50,
    on_hand: 100,
    reserved: 8,
    safety_buffer: 2,
  }) as Mother;
const offer = (id: string, channel_id: string, mother_id: string, ean: string, pack = 1) =>
  ({
    id,
    mother_id,
    channel_id,
    ean,
    organization_id: "co",
    bol_offer_id: id,
    pieces_from_mother: pack,
    mapping_status: "CONFIRMED",
    fulfillment: "FBR",
  }) as Offer;
const now = new Date("2026-03-29T21:59:59Z");
const catalog = catalogIndex(
  [product("a"), product("b")],
  [
    offer("1", "north", "a", "123", 6),
    offer("2", "north", "a", "234"),
    offer("3", "south", "b", "123"),
  ],
  [],
);
function order(channel: string, id: string, code: string, n = 1, method = "FBR"): RecordRow {
  return {
    kind: "order",
    organization_id: "co",
    channel_id: channel,
    external_id: id,
    status: "OPEN",
    occurred_at: now.toISOString(),
    raw: {
      orderItems: [
        {
          product: { ean: code },
          quantity: n,
          unitPrice: 10,
          fulfilment: { method, latestDeliveryDate: "2026-03-29" },
        },
      ],
    },
  } as RecordRow;
}
describe("one calculation behind list, report and home", () => {
  test("Amsterdam clock covers both DST edges, deadline includes whole delivery day", () => {
    expect(amsterdamDayStart(now).toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(amsterdamDayStart(now, 1).toISOString()).toBe("2026-03-29T22:00:00.000Z");
    const fall = new Date("2026-10-25T18:55:00Z");
    expect(+amsterdamDayStart(fall, 1) - +amsterdamDayStart(fall)).toBe(25 * 3600000);
    expect(pastDeadline("2026-03-29", now)).toBe(false);
    expect(pastDeadline("2026-03-29", new Date(+now + 1000))).toBe(true);
  });
  test("one order per channel, all FBB open, physical pieces vs offer units", () => {
    const rows = [
      order("north", "01", "123", 2),
      order("north", "01", "123", 2),
      order("north", "02", "234"),
      order("south", "01", "123"),
      order("north", "03", "999", 1, "FBB"),
    ];
    const view = dailySnapshot(salesIndex(catalog, [], rows, [], [], now).primary, now);
    expect(view.open.length).toBe(4);
    expect(view.today.length).toBe(4);
    expect(view.amount).toBe(5000);
    expect(view.profit).toBeNull();
    expect(view.missingPieces).toBeNull();
    expect(view.top[0]).toMatchObject({
      key: "a",
      pieces: 13,
      units: 3,
      amount: 3000,
      profit: 1400,
    });
    expect(view.top.find((t) => t.key === "b")?.units).toBe(1);
    expect(catalog.keywords(product("a"))).toContain("234");
    expect(view.share).toBe(100);
  });
  test("exclude cancelled and future-day sales, preserve old open orders", () => {
    const rows = [
      { ...order("north", "1", "123"), status: "CANCELLED" },
      { ...order("north", "2", "234"), occurred_at: "2026-03-28T03:00:00Z" },
      { ...order("north", "3", "234"), occurred_at: "2026-03-30T06:00:00Z" },
    ];
    const view = dailySnapshot(salesIndex(catalog, [], rows, [], [], now).primary, now);
    expect(view.today).toHaveLength(0);
    expect(view.open).toHaveLength(2);
    expect(view.top).toHaveLength(0);
    expect(view.share).toBeNull();
  });
  test("cancelled orders retain product search and original quantity without affecting turnover", () => {
    const row = order("north", "gone", "123", 2);
    row.raw = {
      orderItems: [{ product: { ean: "123" }, quantity: 2, quantityCancelled: 2, unitPrice: 10 }],
    };
    const bare = { ...order("north", "closed", "123"), status: "CANCELLED" };
    const cancelled = salesIndex(catalog, [], [row, bare], [], [], now).bol;
    const found = orderFilter(attachShipping(cancelled, []), { query: "P-a", stage: "cancelled" });
    expect(found).toHaveLength(2);
    expect(found[0]!.lines[0]).toMatchObject({ units: 0, cancelledUnits: 2, pieces: 0 });
    expect(found[1]!.lines[0]).toMatchObject({ units: 0, cancelledUnits: 1, pieces: 0 });
    expect(found.map((o) => o.amount)).toEqual([0, 0]);
    expect(dailySnapshot(found, now)).toMatchObject({ amount: 0, profit: 0, top: [] });
  });
  test("historical cost, composite packs and missing values", () => {
    const combo = { ...product("kit"), kind: "composite" };
    const c = catalogIndex(
      [combo, product("a"), { ...product("b"), on_hand: 45 }],
      [],
      [
        { composite_mother_id: "kit", component_mother_id: "a", qty_per_unit: 4 },
        { composite_mother_id: "kit", component_mother_id: "b", qty_per_unit: 3 },
      ] as Part[],
      [{ mother_id: "a", unit_price_cents: 75, created_at: "2026-01-05" }] as Price[],
    );
    expect(c.quantity(combo)).toBe(11);
    expect(c.purchase(combo, now.toISOString())).toBe(600);
    expect(c.purchase(combo, "2025-12-01")).toBeNull();
    expect(delta(100, 0)).toBeNull();
    expect(totalKnown([0, null])).toBeNull();
  });
});

import {
  orderMatches,
  packRows,
  possibleTasks,
  orderFilter,
  attachShipping,
} from "../src/lib/order-view";
import { salesReport } from "../src/lib/reports";
import type { Line } from "../src/lib/commerce";
test("packing prints saved recipes with final, un-cancelled totals only", () => {
  const line = {
    order_qty: 3,
    cancelled_units: 1,
    stock_recipe: [{ pieces: 6, id: "1", name: "saved", location: "old" }],
  } as unknown as Line;
  expect(packRows([line])[0]).toMatchObject({ pieces: 12, name: "saved", location: "old" });
  expect(packRows([line, line])[0]?.pieces).toBe(24);
  expect(packRows([{ ...line, cancelled_units: 3 }])).toHaveLength(0);
});
test("daily links, report period, store scope and protected external orders use one source", () => {
  const all = salesIndex(
    catalog,
    [],
    [order("north", "01", "123"), order("south", "02", "123")],
    [],
    [],
    now,
  ).all;
  expect(orderMatches(all[0]!, "open", now)).toBe(true);
  expect(possibleTasks(all[0]!)).not.toContain("shipped");
  expect(orderFilter(attachShipping(all, []), { source: "bol", stage: "today" }, now)).toHaveLength(
    2,
  );
  expect(salesReport(all, { period: "today", source: "bol" }, now).amount).toBe(2000);
  expect(salesReport(all, { period: "today", source: "bol", mother: "a" }, now).amount).toBe(1000);
  expect(salesReport(all, { period: "today", source: "manual" }, now).orders).toHaveLength(0);
});
