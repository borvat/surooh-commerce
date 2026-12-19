import { describe, expect, test } from "bun:test";
import { MotherStockEngine, type ChildOffer, type MotherProduct } from "../src/lib/mother-stock";
import {
  allocateFairScarcity,
  BolOrderImporter,
  repriceChild,
  ReturnsPortal,
} from "../src/lib/phase2";

const base = {
  bolOfferId: "o",
  fulfillment: "FBR" as const,
  mappingStatus: "CONFIRMED" as const,
  stockCap: null,
  stockFloor: null,
  paused: false,
  lastPushedQty: null,
};
function engine(motherQty = 100) {
  const mothers: MotherProduct[] = [
    {
      id: "a",
      sku: "SUROOH-A-001",
      name: "A",
      onHand: motherQty,
      reserved: 0,
      safetyBuffer: 0,
      basePriceCents: 300,
    },
    {
      id: "b",
      sku: "SUROOH-B-001",
      name: "B",
      onHand: 40,
      reserved: 0,
      safetyBuffer: 0,
      basePriceCents: 200,
    },
  ];
  const children: ChildOffer[] = [
    {
      ...base,
      id: "s1",
      ean: "111",
      sellerAccount: "IBBO",
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
      priceCents: 1495,
    },
    {
      ...base,
      id: "s2",
      ean: "222",
      sellerAccount: "SOROH",
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
      priceCents: 1495,
    },
    {
      ...base,
      id: "pack6",
      ean: "666",
      sellerAccount: "IBBO",
      recipe: [{ motherId: "a", qtyPerUnit: 6 }],
      priceCents: 4995,
    },
    {
      ...base,
      id: "bundle",
      ean: "999",
      sellerAccount: "SOROH",
      priceCents: 2495,
      recipe: [
        { motherId: "a", qtyPerUnit: 2 },
        { motherId: "b", qtyPerUnit: 1 },
      ],
    },
  ];
  const e = new MotherStockEngine(mothers, children, {
    scarcity: { mode: "fair", threshold: 20 },
  });
  e.syncChildReferences();
  return e;
}

describe("bol order import binding", () => {
  test("order per account deducts mother by recipe; duplicate idempotent", async () => {
    const e = engine();
    const imp = new BolOrderImporter(e);
    const r1 = await imp.importOrder({
      account: "IBBO",
      orderId: "ORD-1",
      lines: [{ ean: "666", reference: "SUROOH-A-001", quantity: 3 }],
    });
    expect(r1[0]?.status).toBe("reserved");
    expect(e.mother("a").reserved).toBe(18); // 3 packs x 6 pieces
    const dup = await imp.importOrder({
      account: "IBBO",
      orderId: "ORD-1",
      lines: [{ ean: "666", reference: "SUROOH-A-001", quantity: 3 }],
    });
    expect(dup[0]?.status).toBe("duplicate");
    expect(e.mother("a").reserved).toBe(18); // no double deduction
    const r2 = await imp.importOrder({
      account: "SOROH",
      orderId: "ORD-2",
      lines: [{ ean: "999", quantity: 10 }],
    });
    expect(r2[0]?.status).toBe("reserved");
    expect(e.mother("a").reserved).toBe(38); // +10 bundles x 2
    expect(e.mother("b").reserved).toBe(10);
    expect(e.ledgerForAccount("SOROH").length).toBe(2);
  });

  test("unknown/ambiguous deducts nothing, goes to review", async () => {
    const e = engine();
    const imp = new BolOrderImporter(e);
    const r = await imp.importOrder({
      account: "IBBO",
      orderId: "ORD-X",
      lines: [
        { ean: "000-unknown", quantity: 5 },
        { reference: "SUROOH-A-001", quantity: 2 },
      ],
    });
    expect(r[0]?.status).toBe("review");
    expect(r[1]?.status).toBe("review"); // family of EANs, EAN required
    expect(e.mother("a").reserved).toBe(0);
    expect(e.reviewQueue.length).toBeGreaterThan(0);
  });

  test("cancellation releases, return restocks via portal", async () => {
    const e = engine();
    const imp = new BolOrderImporter(e);
    await imp.importOrder({
      account: "IBBO",
      orderId: "ORD-3",
      lines: [{ ean: "111", quantity: 4 }],
    });
    expect(e.mother("a").reserved).toBe(4);
    imp.cancel("ORD-3", "111");
    expect(e.mother("a").reserved).toBe(0);

    await imp.importOrder({
      account: "IBBO",
      orderId: "ORD-4",
      lines: [{ ean: "666", quantity: 2 }],
    });
    imp.ship("ORD-4", "666");
    expect(e.mother("a").onHand).toBe(88);
    const portal = new ReturnsPortal(e);
    const c = portal.request("IBBO", "ORD-4", "666", 2, "verkeerde maat");
    portal.issueLabel(c.id);
    expect(c.label?.simulated).toBe(true);
    portal.receive(c.id);
    portal.inspect(c.id, "restock");
    expect(c.motherRestocked).toBe(true);
    expect(e.mother("a").onHand).toBe(100);
    portal.close(c.id);
    expect(c.refundState).toBe("paid_simulated");
  });

  test("repair/dispose never restock mother", async () => {
    const e = engine();
    const imp = new BolOrderImporter(e);
    await imp.importOrder({
      account: "SOROH",
      orderId: "ORD-5",
      lines: [{ ean: "222", quantity: 3 }],
    });
    imp.ship("ORD-5", "222");
    const portal = new ReturnsPortal(e);
    const c = portal.request("SOROH", "ORD-5", "222", 3, "defect");
    portal.issueLabel(c.id);
    portal.receive(c.id);
    portal.inspect(c.id, "dispose");
    expect(c.motherRestocked).toBe(false);
    expect(e.mother("a").onHand).toBe(97);
    expect(c.refundState).toBe("approved");
  });
});

describe("repricer per child (dry-run)", () => {
  const input = {
    commissionPct: 12.4,
    shippingCents: 600,
    returnsCents: 100,
    competitorPriceCents: null,
    weHoldKoopblok: false,
    ceilingCents: 2995,
  };
  test("floor from mother base x pieces + channel, grossed up", () => {
    const e = engine();
    const single = e.childOffer("111", "IBBO");
    // (300+600+100)/(1-.124-.10)=1000/.776=1289
    const d = repriceChild(e, single, input);
    expect(d.floorCents).toBe(1289);
    expect(d.action).toBe("hold");
    expect(d.dryRun).toBe(true);
    const pack = e.childOffer("666", "IBBO");
    // (1800+700)/.776=3222
    expect(repriceChild(e, pack, input).floorCents).toBe(3222);
  });

  test("losing child raised to floor, never below; koopblok not bought at loss", () => {
    const e = engine();
    const single = e.childOffer("111", "IBBO");
    single.priceCents = 999; // below floor 1289
    const d = repriceChild(e, single, input);
    expect(d.action).toBe("raise");
    expect(d.proposedCents).toBe(1289);
    single.priceCents = 1495;
    const blocked = repriceChild(e, single, { ...input, competitorPriceCents: 1200 });
    expect(blocked.action).toBe("blocked_below_floor");
    expect(blocked.proposedCents).toBe(1495);
    const win = repriceChild(e, single, { ...input, competitorPriceCents: 1400 });
    expect(win.action).toBe("lower_to_win");
    expect(win.proposedCents).toBe(1399);
  });

  test("missing commission = غير مثبت, price held", () => {
    const e = engine();
    const d = repriceChild(e, e.childOffer("111", "IBBO"), { ...input, commissionPct: null });
    expect(d.action).toBe("unknown_inputs");
    expect(d.proposedCents).toBe(1495);
  });
});

describe("fair scarcity allocation", () => {
  test("guarantees first, remainder rotates fairly", () => {
    const demands = [
      { accountId: "A", demand: 10, guaranteedReserve: 3 },
      { accountId: "B", demand: 10, guaranteedReserve: 0 },
      { accountId: "C", demand: 10, guaranteedReserve: 0 },
    ];
    const { allocations, nextRotationStart } = allocateFairScarcity(10, demands, 0);
    // guarantee A=3, remaining 7 dealt A,B,C,A,B,C,A -> A=6,B=2,C=2
    expect(allocations.get("A")).toBe(6);
    expect(allocations.get("B")).toBe(2);
    expect(allocations.get("C")).toBe(2);
    expect(nextRotationStart).toBe(1);
  });

  test("no account starved across cycles; demand caps respected", () => {
    const demands = [
      { accountId: "A", demand: 5 },
      { accountId: "B", demand: 5 },
      { accountId: "C", demand: 1 },
    ];
    let rot = 0;
    const totals = new Map<string, number>();
    for (let cycle = 0; cycle < 3; cycle++) {
      const r = allocateFairScarcity(4, demands, rot);
      rot = r.nextRotationStart;
      for (const [k, v] of r.allocations) totals.set(k, (totals.get(k) ?? 0) + v);
      expect(r.allocations.get("C")).toBeLessThanOrEqual(1);
    }
    // 12 pieces over 3 cycles, C capped at 1/cycle
    expect(totals.get("C")).toBe(3);
    expect((totals.get("A") ?? 0) + (totals.get("B") ?? 0)).toBe(9);
    expect(Math.abs((totals.get("A") ?? 0) - (totals.get("B") ?? 0))).toBeLessThanOrEqual(2);
  });

  test("guarantees exceeding stock are shared fairly, not first-come", () => {
    const demands = [
      { accountId: "A", demand: 10, guaranteedReserve: 8 },
      { accountId: "B", demand: 10, guaranteedReserve: 8 },
    ];
    const { allocations } = allocateFairScarcity(10, demands, 0);
    expect(allocations.get("A")).toBe(5);
    expect(allocations.get("B")).toBe(5);
  });
});
