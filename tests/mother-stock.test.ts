import { describe, expect, test } from "bun:test";
import {
  MotherStockEngine,
  planPushes,
  type ChildOffer,
  type MotherProduct,
  type RecipeLine,
} from "../src/lib/mother-stock";

const eans = Array.from({ length: 10 }, (_, i) => `87853039128${String(i).padStart(2, "0")}`);
const mother = (id: string, onHand: number, safetyBuffer = 0): MotherProduct => ({
  id,
  sku: id.toUpperCase(),
  name: id,
  onHand,
  reserved: 0,
  safetyBuffer,
});
const offer = (ean: string, recipe: RecipeLine[], extra: Partial<ChildOffer> = {}): ChildOffer => ({
  id: `child-${ean}`,
  ean,
  bolOfferId: `offer-${ean}`,
  sellerAccount: "IBBO",
  fulfillment: "FBR",
  mappingStatus: "CONFIRMED",
  recipe,
  stockCap: null,
  stockFloor: null,
  paused: false,
  lastPushedQty: null,
  ...extra,
});

describe("scenario 1: mother -> 10 bol EANs, one pool", () => {
  const setup = (onHand = 100) => {
    const a = mother("a", onHand);
    const children = eans.map((ean) => offer(ean, [{ motherId: "a", qtyPerUnit: 1 }]));
    return { a, children, engine: new MotherStockEngine([a], children) };
  };

  test("all 10 EANs show mother availability, never summed", () => {
    expect([...setup().engine.targets().values()]).toEqual(Array(10).fill(100));
  });

  test("sales across EANs deduct mother; every target drops; ledger names EAN+order", async () => {
    const { engine, a } = setup();
    await engine.reserve(eans[0], 3, "ORD-1");
    await engine.reserve(eans[4], 2, "ORD-2");
    await engine.reserve(eans[9], 5, "ORD-3");
    expect([a.reserved, engine.available("a")]).toEqual([10, 90]);
    expect([...engine.targets().values()]).toEqual(Array(10).fill(90));
    expect(engine.ledger.map((l) => [l.ean, l.orderRef, l.pieces])).toEqual([
      [eans[0], "ORD-1", 3],
      [eans[4], "ORD-2", 2],
      [eans[9], "ORD-3", 5],
    ]);
  });

  test("concurrent last-unit race: exactly one wins", async () => {
    const { engine, a } = setup(1);
    const r = await Promise.allSettled([
      engine.reserve(eans[0], 1, "ORD-A"),
      engine.reserve(eans[1], 1, "ORD-B"),
      engine.reserve(eans[2], 1, "ORD-C"),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect([a.reserved, engine.available("a")]).toEqual([1, 0]);
  });

  test("idempotent re-import; cancel releases; ship+return restocks", async () => {
    const { engine, a } = setup(10);
    await engine.reserve(eans[0], 4, "ORD-1");
    await engine.reserve(eans[0], 4, "ORD-1");
    expect(a.reserved).toBe(4);
    engine.cancel("ORD-1", eans[0]);
    expect(engine.available("a")).toBe(10);
    await engine.reserve(eans[1], 4, "ORD-2");
    engine.ship("ORD-2", eans[1]);
    expect([a.onHand, a.reserved]).toEqual([6, 0]);
    engine.restockReturn("ORD-2", eans[1]);
    expect(a.onHand).toBe(10);
  });

  test("cap/floor/paused/FBB/unconfirmed sell 0; push payloads exact", async () => {
    const { engine, children } = setup();
    children[0].stockCap = 5;
    children[1].stockFloor = 100;
    children[2].paused = true;
    children[3].fulfillment = "FBB";
    children[4].mappingStatus = "PENDING";
    const t = engine.targets();
    expect([
      t.get(eans[0]),
      t.get(eans[1]),
      t.get(eans[2]),
      t.get(eans[3]),
      t.get(eans[4]),
    ]).toEqual([5, 0, 0, 0, 0]);
    children.forEach((c) => (c.lastPushedQty = engine.offerAvailability(c)));
    await engine.reserve(eans[5], 10, "ORD-1");
    const rows = planPushes(engine);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.simulated && r.payload.managedByRetailer)).toBe(true);
    expect(rows.find((r) => r.ean === eans[5])?.payload.amount).toBe(90);
  });
});

describe("scenario 2: bundle EAN = 2A + 1B, shared with standalone", () => {
  const BUNDLE = "8785303912900";
  const setup = () => {
    const a = mother("a", 100);
    const b = mother("b", 40);
    const children = [
      offer(eans[0], [{ motherId: "a", qtyPerUnit: 1 }]),
      offer(eans[1], [{ motherId: "b", qtyPerUnit: 1 }]),
      offer(BUNDLE, [
        { motherId: "a", qtyPerUnit: 2 },
        { motherId: "b", qtyPerUnit: 1 },
      ]),
    ];
    return { a, b, engine: new MotherStockEngine([a, b], children) };
  };

  test("availability min(floor(A/2), B) = 40; sell 10 bundles -> A 80, B 30", async () => {
    const { engine, a, b } = setup();
    expect(engine.targets().get(BUNDLE)).toBe(40);
    await engine.reserve(BUNDLE, 10, "ORD-B1");
    expect([engine.available("a"), engine.available("b")]).toEqual([80, 30]);
    expect(engine.targets().get(eans[0])).toBe(80); // standalone A sees same pool
    expect(engine.targets().get(BUNDLE)).toBe(30);
    expect(engine.ledger.map((l) => [l.ean, l.motherId, l.pieces])).toEqual([
      [BUNDLE, "a", 20],
      [BUNDLE, "b", 10],
    ]);
    expect([a.reserved, b.reserved]).toEqual([20, 10]);
  });

  test("cancel/return restocks all components", async () => {
    const { engine } = setup();
    await engine.reserve(BUNDLE, 10, "ORD-B1");
    engine.cancel("ORD-B1", BUNDLE);
    expect([engine.available("a"), engine.available("b")]).toEqual([100, 40]);
    await engine.reserve(BUNDLE, 10, "ORD-B2");
    engine.ship("ORD-B2", BUNDLE);
    engine.restockReturn("ORD-B2", BUNDLE);
    expect([engine.available("a"), engine.available("b")]).toEqual([100, 40]);
  });

  test("one component zero -> bundle 0, other standalone still sells; race on last B", async () => {
    const a = mother("a", 100);
    const b = mother("b", 1);
    const engine = new MotherStockEngine(
      [a, b],
      [
        offer(eans[0], [{ motherId: "a", qtyPerUnit: 1 }]),
        offer(BUNDLE, [
          { motherId: "a", qtyPerUnit: 2 },
          { motherId: "b", qtyPerUnit: 1 },
        ]),
      ],
    );
    const r = await Promise.allSettled([
      engine.reserve(BUNDLE, 1, "ORD-X"),
      engine.reserve(BUNDLE, 1, "ORD-Y"),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(engine.targets().get(BUNDLE)).toBe(0);
    expect(engine.targets().get(eans[0])).toBe(98);
    await engine.reserve(eans[0], 8, "ORD-Z");
    expect(engine.available("a")).toBe(90);
  });

  test("all-or-nothing: insufficient B reserves no A", async () => {
    const { engine, a } = setup();
    await expect(engine.reserve(BUNDLE, 41, "ORD-BIG")).rejects.toThrow("insufficient");
    expect(a.reserved).toBe(0);
    expect(engine.ledger).toHaveLength(0);
  });
});

describe("scenario 3: multi-pack EANs share mother pool", () => {
  const SINGLE = eans[0],
    PACK2 = "8785303912910",
    PACK6 = "8785303912911";
  const setup = (onHand = 100) => {
    const a = mother("a", onHand);
    const engine = new MotherStockEngine(
      [a],
      [
        offer(SINGLE, [{ motherId: "a", qtyPerUnit: 1 }]),
        offer(PACK2, [{ motherId: "a", qtyPerUnit: 2 }]),
        offer(PACK6, [{ motherId: "a", qtyPerUnit: 6 }]),
      ],
    );
    return { a, engine };
  };

  test("mother 100 -> single 100, 2-pack 50, 6-pack 16", () => {
    const t = setup().engine.targets();
    expect([t.get(SINGLE), t.get(PACK2), t.get(PACK6)]).toEqual([100, 50, 16]);
  });

  test("sell 3x 6-pack + 5 singles -> mother 77, availabilities recomputed", async () => {
    const { engine, a } = setup();
    await engine.reserve(PACK6, 3, "ORD-P1");
    await engine.reserve(SINGLE, 5, "ORD-S1");
    expect(a.reserved).toBe(23);
    expect(engine.available("a")).toBe(77);
    const t = engine.targets();
    expect([t.get(SINGLE), t.get(PACK2), t.get(PACK6)]).toEqual([77, 38, 12]);
    expect(engine.ledger[0]).toMatchObject({ ean: PACK6, pieces: 18 });
  });

  test("mother 5 -> 6-pack 0, single 5, 2-pack 2; remainder sells as singles", async () => {
    const { engine } = setup(5);
    const t = engine.targets();
    expect([t.get(SINGLE), t.get(PACK2), t.get(PACK6)]).toEqual([5, 2, 0]);
    await engine.reserve(PACK2, 2, "ORD-P2");
    expect(engine.available("a")).toBe(1);
    await engine.reserve(SINGLE, 1, "ORD-S2");
    expect(engine.available("a")).toBe(0);
  });

  test("race on last pieces; cancel restocks N", async () => {
    const { engine, a } = setup(6);
    const r = await Promise.allSettled([
      engine.reserve(PACK6, 1, "ORD-R1"),
      engine.reserve(SINGLE, 6, "ORD-R2"),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(a.reserved).toBe(6);
    const winner = r[0].status === "fulfilled" ? [PACK6, "ORD-R1"] : [SINGLE, "ORD-R2"];
    engine.cancel(winner[1], winner[0]);
    expect(engine.available("a")).toBe(6);
  });
});
