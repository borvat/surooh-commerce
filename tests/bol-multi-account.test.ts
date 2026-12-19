import { describe, expect, test } from "bun:test";
import {
  MotherStockEngine,
  planAccountPushes,
  dispatchAccountPushes,
  type BolAccount,
  type ChildOffer,
  type MotherProduct,
} from "../src/lib/mother-stock";

// Mother A=100, B=40. Account A: 6 EANs. Account B: 4 EANs incl.
// bundle (2A+1B) and 6-pack. Same EAN on both accounts on purpose.
const SHARED_EAN = "8785303912800";
function setup(extra: ConstructorParameters<typeof MotherStockEngine>[2] = {}) {
  const mothers: MotherProduct[] = [
    {
      id: "a",
      sku: "SUROOH-A-001",
      name: "Moeder A",
      onHand: 100,
      reserved: 0,
      safetyBuffer: 0,
      supplierReference: "SUP-A-991",
      internalBarcode: "INT-A-001",
    },
    { id: "b", sku: "SUROOH-B-001", name: "Moeder B", onHand: 40, reserved: 0, safetyBuffer: 0 },
  ];
  const base = {
    fulfillment: "FBR" as const,
    mappingStatus: "CONFIRMED" as const,
    stockCap: null,
    stockFloor: null,
    paused: false,
    lastPushedQty: null,
  };
  const children: ChildOffer[] = [
    ...Array.from({ length: 6 }, (_, i) => ({
      ...base,
      id: `a-${i}`,
      ean: i === 0 ? SHARED_EAN : `878530391281${i}`,
      bolOfferId: `offer-a-${i}`,
      sellerAccount: "ACC-A",
      accountReference: "SUROOH-A-001",
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
    })),
    {
      ...base,
      id: "b-0",
      ean: SHARED_EAN,
      bolOfferId: "offer-b-0",
      sellerAccount: "ACC-B",
      accountReference: "SUROOH-A-001",
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
    },
    {
      ...base,
      id: "b-1",
      ean: "8785303912821",
      bolOfferId: "offer-b-1",
      sellerAccount: "ACC-B",
      accountReference: "SUROOH-A-001",
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
    },
    {
      ...base,
      id: "b-bundle",
      ean: "8785303912822",
      bolOfferId: "offer-b-bundle",
      sellerAccount: "ACC-B",
      accountReference: "SUROOH-A-001",
      recipe: [
        { motherId: "a", qtyPerUnit: 2 },
        { motherId: "b", qtyPerUnit: 1 },
      ],
    },
    {
      ...base,
      id: "b-pack6",
      ean: "8785303912823",
      bolOfferId: "offer-b-pack6",
      sellerAccount: "ACC-B",
      accountReference: "SUROOH-A-001",
      recipe: [{ motherId: "a", qtyPerUnit: 6 }],
    },
    {
      ...base,
      id: "b-lvb",
      ean: "8785303912824",
      bolOfferId: "offer-b-lvb",
      sellerAccount: "ACC-B",
      accountReference: "SUROOH-A-001",
      fulfillment: "FBB" as const,
      lvbStock: 25,
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
    },
  ];
  const accounts: BolAccount[] = [
    {
      id: "ACC-A",
      name: "Account A",
      credentialRef: "bol-acc-a",
      priority: 1,
      marginScore: 10,
      active: true,
    },
    {
      id: "ACC-B",
      name: "Account B",
      credentialRef: "bol-acc-b",
      priority: 2,
      marginScore: 20,
      active: true,
    },
  ];
  return new MotherStockEngine(mothers, children, {
    accounts,
    aliases: [{ motherId: "a", kind: "old_sku", value: "OLD-A-77" }],
    ...extra,
  });
}

describe("multi-account mother stock", () => {
  test("sales across accounts deduct one mother; same EAN scoped per account", async () => {
    const e = setup();
    expect(e.targetsByAccount().get(`ACC-A:${SHARED_EAN}`)).toBe(100);
    expect(e.targetsByAccount().get(`ACC-B:${SHARED_EAN}`)).toBe(100);
    await e.reserve(SHARED_EAN, 10, "ORD-A1", "ACC-A");
    await e.reserve(SHARED_EAN, 5, "ORD-B1", "ACC-B");
    await e.reserve("8785303912822", 10, "ORD-B2", "ACC-B"); // bundle: A-20 B-10
    await e.reserve("8785303912823", 2, "ORD-B3", "ACC-B"); // pack6: A-12
    expect(e.available("a")).toBe(100 - 10 - 5 - 20 - 12); // 53
    expect(e.available("b")).toBe(30);
    expect(e.targetsByAccount().get(`ACC-A:${SHARED_EAN}`)).toBe(53);
    expect(e.ledgerForAccount("ACC-A").length).toBe(1);
    expect(e.ledgerForAccount("ACC-B").length).toBe(4); // 1 + bundle 2 lines + pack 1
    expect(e.ledger[0]?.motherSku).toBe("SUROOH-A-001");
    expect(e.ledger[0]?.accountReference).toBe("SUROOH-A-001"); // copied from mother
    // cancel on B restocks mother regardless of account
    e.cancel("ORD-B3", "8785303912823");
    expect(e.available("a")).toBe(65);
  });

  test("guaranteed reserve + account cap respected", async () => {
    const e = setup({
      policies: [
        { accountId: "ACC-A", motherId: "a", guaranteedReserve: 30 },
        { accountId: "ACC-B", motherId: "a", accountCap: 50 },
      ],
    });
    expect(e.accountPool("ACC-A", "a")).toBe(100);
    expect(e.accountPool("ACC-B", "a")).toBe(50); // cap binds before 100-30=70
    await e.reserve(SHARED_EAN, 80, "ORD-A1", "ACC-A");
    expect(e.available("a")).toBe(20);
    expect(e.accountPool("ACC-B", "a")).toBe(0); // A's last 30 protected
    await expect(e.reserve(SHARED_EAN, 1, "ORD-B1", "ACC-B")).rejects.toThrow("account pool 0");
  });

  test("race across accounts on last unit: one wins", async () => {
    const e = setup();
    e.mother("a").onHand = 1;
    const results = await Promise.allSettled([
      e.reserve(SHARED_EAN, 1, "ORD-A1", "ACC-A"),
      e.reserve(SHARED_EAN, 1, "ORD-B1", "ACC-B"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(e.available("a")).toBe(0);
  });

  test("scarcity policy: fair split default, margin configurable", () => {
    const fair = setup({ scarcity: { mode: "fair", threshold: 10 } });
    fair.mother("a").onHand = 10;
    expect(fair.accountPool("ACC-A", "a")).toBe(5);
    expect(fair.accountPool("ACC-B", "a")).toBe(5);
    const margin = setup({ scarcity: { mode: "margin", threshold: 10 } });
    margin.mother("a").onHand = 10;
    expect(margin.accountPool("ACC-B", "a")).toBe(10); // higher marginScore
    expect(margin.accountPool("ACC-A", "a")).toBe(0);
  });

  test("push failure isolated per account; retry idempotent", () => {
    const e = setup();
    const rows = planAccountPushes(e);
    expect(rows.filter((r) => r.sellerAccount === "ACC-A").length).toBe(6);
    expect(rows.filter((r) => r.sellerAccount === "ACC-B").length).toBe(4); // LVB excluded
    const first = dispatchAccountPushes(rows, new Set(["ACC-B"]));
    expect(first).toEqual({ sent: 6, failed: 4 });
    const retry = dispatchAccountPushes(rows, new Set());
    expect(retry).toEqual({ sent: 4, failed: 0 });
    expect(dispatchAccountPushes(rows)).toEqual({ sent: 0, failed: 0 });
  });

  test("LVB per account never touches mother", async () => {
    const e = setup();
    expect(e.offerAvailability(e.childOffer("8785303912824", "ACC-B"))).toBe(0);
    await expect(e.reserve("8785303912824", 1, "ORD-L", "ACC-B")).rejects.toThrow("FBB/LVB");
    expect(e.available("a")).toBe(100);
  });
});

describe("mother quantity IS children quantity", () => {
  test("one quantity at mother; every child mirrors it; sell anywhere drops all", async () => {
    const e = setup();
    const singles = e.children.filter(
      (c) => c.recipe.length === 1 && c.recipe[0]?.qtyPerUnit === 1 && c.fulfillment === "FBR",
    );
    expect(singles.length).toBe(8); // 6 on A + 2 on B
    for (const c of singles) expect(e.offerAvailability(c)).toBe(e.available("a")); // 100 = 100
    await e.reserve(SHARED_EAN, 7, "ORD-Q1", "ACC-B"); // sell on account B
    expect(e.available("a")).toBe(93);
    for (const c of singles) expect(e.offerAvailability(c)).toBe(93); // all children dropped
    // pack/bundle derived from mother quantity only, no child stock of their own
    expect(e.offerAvailability(e.childOffer("8785303912823", "ACC-B"))).toBe(Math.floor(93 / 6));
    expect(e.offerAvailability(e.childOffer("8785303912822", "ACC-B"))).toBe(
      Math.min(Math.floor(93 / 2), 40),
    );
  });
});

describe("children quantities differ by pieces taken from mother", () => {
  test("mother 100: single 100, 2-pack 50, 6-pack 16, bundle 40 — one mother quantity", async () => {
    const e = setup();
    // add a 2-pack child on account A
    e.children.push({
      id: "a-pack2",
      ean: "8785303912830",
      bolOfferId: "offer-a-pack2",
      sellerAccount: "ACC-A",
      accountReference: "SUROOH-A-001",
      fulfillment: "FBR",
      mappingStatus: "CONFIRMED",
      stockCap: null,
      stockFloor: null,
      paused: false,
      lastPushedQty: null,
      recipe: [{ motherId: "a", qtyPerUnit: 2 }],
    });
    expect(e.available("a")).toBe(100);
    expect(e.offerAvailability(e.childOffer(SHARED_EAN, "ACC-A"))).toBe(100); // 1 piece
    expect(e.offerAvailability(e.childOffer("8785303912830", "ACC-A"))).toBe(50); // 2 pieces
    expect(e.offerAvailability(e.childOffer("8785303912823", "ACC-B"))).toBe(16); // 6 pieces, floor
    expect(e.offerAvailability(e.childOffer("8785303912822", "ACC-B"))).toBe(40); // bundle weakest B
    await e.reserve("8785303912830", 10, "ORD-P2", "ACC-A"); // 10 packs = 20 pieces
    expect(e.available("a")).toBe(80);
    expect(e.offerAvailability(e.childOffer(SHARED_EAN, "ACC-B"))).toBe(80);
    expect(e.offerAvailability(e.childOffer("8785303912830", "ACC-A"))).toBe(40);
    expect(e.offerAvailability(e.childOffer("8785303912823", "ACC-B"))).toBe(13); // floor(80/6)
  });
});

describe("SKU/reference identity — mother owns base, children copy", () => {
  test("every child copies mother SKU across accounts/EANs/bundle/pack", () => {
    const e = setup();
    for (const c of e.children) expect(e.inheritedReference(c)).toBe("SUROOH-A-001");
    expect(e.syncChildReferences()).toBe(0); // already copied
    const drifted = e.childOffer(SHARED_EAN, "ACC-B");
    drifted.accountReference = "DIRTY-STOCKITUP-SKU";
    expect(e.syncChildReferences()).toBe(1); // re-copied from mother
    expect(drifted.accountReference).toBe("SUROOH-A-001");
  });

  test("changing mother SKU propagates to all children with history", async () => {
    const e = setup();
    e.renameMotherSku("a", "SUROOH-A-2026");
    for (const c of e.children) expect(c.accountReference).toBe("SUROOH-A-2026");
    expect(e.skuHistory).toEqual([
      expect.objectContaining({ motherId: "a", from: "SUROOH-A-001", to: "SUROOH-A-2026" }),
    ]);
    expect(() => e.renameMotherSku("a", "SUROOH-B-001")).toThrow("another mother");
    await e.importOrderLine(
      "ACC-B",
      { ean: "8785303912822", accountReference: "SUROOH-A-2026" },
      5,
      "ORD-IMP-1",
    );
    expect(e.available("a")).toBe(90); // bundle deducts by mother family
    expect(e.available("b")).toBe(35);
    expect(e.ledger[0]?.motherSku).toBe("SUROOH-A-2026");
  });

  test("EAN distinguishes offer; mother reference alone is family -> review", () => {
    const e = setup();
    expect(e.resolveOffer("ACC-A", { ean: SHARED_EAN }).offer?.id).toBe("a-0");
    expect(e.resolveOffer("ACC-B", { ean: SHARED_EAN }).offer?.id).toBe("b-0");
    const fam = e.resolveOffer("ACC-A", { accountReference: "SUROOH-A-001" });
    expect(fam.status).toBe("review"); // 6 EANs share the copied reference
    expect(fam.reason).toContain("EAN required");
  });

  test("unknown/dirty identity queued, nothing deducted", async () => {
    const e = setup();
    await expect(
      e.importOrderLine("ACC-A", { accountReference: "DIRTY-STOCKITUP-SKU" }, 1, "ORD-X"),
    ).rejects.toThrow("not bound");
    expect(e.reviewQueue.length).toBe(1);
    expect(e.available("a")).toBe(100);
    expect(e.ledger.length).toBe(0);
  });

  test("drifted child reference blocked until re-copied from mother", () => {
    const e = setup();
    const c = e.childOffer(SHARED_EAN, "ACC-A");
    c.accountReference = "SOMEONE-ELSES-REF";
    const r = e.resolveOffer("ACC-A", { ean: SHARED_EAN });
    expect(r.status).toBe("conflict");
    expect(e.offerAvailability(c)).toBe(0); // push blocked
    e.syncChildReferences();
    expect(e.resolveOffer("ACC-A", { ean: SHARED_EAN }).status).toBe("resolved");
  });

  test("alias search finds mother by any reference", () => {
    const e = setup();
    for (const q of ["SUROOH-A", "SUP-A-991", "INT-A-001", "OLD-A-77", SHARED_EAN])
      expect(e.searchMothers(q).map((m) => m.sku)).toContain("SUROOH-A-001");
    expect(e.searchMothers("NOPE")).toEqual([]);
    const refs = e.referencesFor("a");
    expect(refs.some((r) => r.kind === "canonical_sku")).toBe(true);
    expect(refs.some((r) => r.kind === "copied_mother_ref" && r.accountId === "ACC-B")).toBe(true);
  });
});

describe("pricing: mother base price, each child its own price", () => {
  test("same mother, different child prices; pack/bundle margin from base x pieces", () => {
    const e = setup();
    e.mother("a").basePriceCents = 300; // €3.00 base
    e.mother("b").basePriceCents = 200;
    const singleA = e.childOffer(SHARED_EAN, "ACC-A");
    const singleB = e.childOffer(SHARED_EAN, "ACC-B");
    const pack6 = e.childOffer("8785303912823", "ACC-B");
    const bundle = e.childOffer("8785303912822", "ACC-B");
    e.setChildPrice(SHARED_EAN, "ACC-A", 995);
    e.setChildPrice(SHARED_EAN, "ACC-B", 1195); // same EAN, other account, own price
    e.setChildPrice("8785303912823", "ACC-B", 3995); // pack priced on its own, not 6x995
    e.setChildPrice("8785303912822", "ACC-B", 1495);
    expect(e.childMargin(singleA)).toEqual({ marginCents: 695, marginPct: 69.8 });
    expect(e.childMargin(singleB)?.marginCents).toBe(895);
    expect(e.childCostBaseCents(pack6)).toBe(1800); // 6 x 300
    expect(e.childMargin(pack6)?.marginCents).toBe(2195);
    expect(e.childCostBaseCents(bundle)).toBe(800); // 2x300 + 200
    expect(e.childMargin(bundle)?.marginCents).toBe(695);
    expect(e.childPriceFloorCents(singleA, 25)).toBe(400); // repricer floor from base
  });

  test("price change isolation: siblings and mother untouched; missing base = null", () => {
    const e = setup();
    e.setChildPrice(SHARED_EAN, "ACC-A", 995);
    expect(e.childOffer(SHARED_EAN, "ACC-B").priceCents ?? null).toBeNull();
    expect(e.mother("a").basePriceCents ?? null).toBeNull();
    expect(e.childMargin(e.childOffer(SHARED_EAN, "ACC-A"))).toBeNull(); // غير مثبت
    e.mother("a").basePriceCents = 300;
    e.setChildPrice(SHARED_EAN, "ACC-A", 795);
    expect(e.childMargin(e.childOffer(SHARED_EAN, "ACC-A"))?.marginCents).toBe(495);
  });
});

describe("name/image: mother editable, child read-only from bol", () => {
  test("child edit rejected; bol refresh updates snapshot + logs; mother edit isolated", () => {
    const e = setup();
    const child = e.childOffer(SHARED_EAN, "ACC-A");
    expect(() => e.editChildBolData()).toThrow("read-only");
    expect(
      e.refreshChildFromBol(
        SHARED_EAN,
        "ACC-A",
        { name: "Bol Titel A", imageUrl: "https://img/a.jpg" },
        "2026-12-19T08:00:00Z",
      ),
    ).toBe(true);
    expect(child.bolName).toBe("Bol Titel A");
    expect(child.bolDataFetchedAt).toBe("2026-12-19T08:00:00Z");
    expect(
      e.refreshChildFromBol(SHARED_EAN, "ACC-A", {
        name: "Bol Titel A",
        imageUrl: "https://img/a.jpg",
      }),
    ).toBe(false);
    e.refreshChildFromBol(SHARED_EAN, "ACC-A", {
      name: "Bol Titel A2",
      imageUrl: "https://img/a.jpg",
    });
    expect(e.bolDataChangeLog.filter((l) => l.field === "name").length).toBe(2);
    e.editMother("a", { name: "Onze Moeder A", imageUrl: "https://img/mother.jpg" });
    expect(e.mother("a").name).toBe("Onze Moeder A");
    expect(child.bolName).toBe("Bol Titel A2"); // untouched by mother edit
    expect(child.bolImageUrl).toBe("https://img/a.jpg");
  });
});

describe("losing child distinguished from mother base price", () => {
  test("losing flagged, profitable not, pack loss uses pieces, basis labelled", () => {
    const e = setup();
    e.mother("a").basePriceCents = 300;
    e.mother("b").basePriceCents = 200;
    e.setChildPrice(SHARED_EAN, "ACC-A", 995); // profitable
    e.setChildPrice(SHARED_EAN, "ACC-B", 250); // losing: 250 < 300
    e.setChildPrice("8785303912823", "ACC-B", 1500); // pack6 cost 1800, losing 300
    e.setChildPrice("8785303912822", "ACC-B", 1495); // bundle cost 800, profitable
    expect(e.childLoss(e.childOffer(SHARED_EAN, "ACC-A"))?.losing).toBe(false);
    const lossB = e.childLoss(e.childOffer(SHARED_EAN, "ACC-B"));
    expect(lossB).toEqual({
      losing: true,
      lossPerSaleCents: 50,
      basis: "base_only", // channel inputs missing: labelled, not invented
      suggestedMinPriceCents: 400,
    });
    expect(e.childLoss(e.childOffer("8785303912823", "ACC-B"))?.lossPerSaleCents).toBe(300);
    const losers = e.losingChildren();
    expect(losers.map((l) => l.offer.ean)).toEqual(["8785303912823", SHARED_EAN]); // worst first
    // with channel inputs the basis upgrades and loss grows honestly
    const withChannel = e.childLoss(e.childOffer(SHARED_EAN, "ACC-A"), {
      commissionCents: 150,
      shippingCents: 600,
      returnsCents: 100,
    });
    expect(withChannel?.basis).toBe("base_plus_channel");
    expect(withChannel?.losing).toBe(true); // 995 < 300+850
    expect(withChannel?.lossPerSaleCents).toBe(155);
    // missing base price: null, never invented
    const e2 = setup();
    e2.setChildPrice(SHARED_EAN, "ACC-A", 100);
    expect(e2.childLoss(e2.childOffer(SHARED_EAN, "ACC-A"))).toBeNull();
    expect(e2.losingChildren()).toEqual([]);
  });
});
