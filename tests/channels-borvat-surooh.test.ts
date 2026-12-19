import { describe, expect, test } from "bun:test";
import { MotherStockEngine, type ChildOffer, type MotherProduct } from "../src/lib/mother-stock";
import {
  BorvatChannelAdapter,
  allocateAcrossChannels,
  borvatCommissionCents,
  type BorvatChild,
} from "../src/lib/borvat-channel";
import { SuroohStoreAdapter, type StoreChild } from "../src/lib/store-channel";

const base = {
  bolOfferId: "o",
  fulfillment: "FBR" as const,
  mappingStatus: "CONFIRMED" as const,
  stockCap: null,
  stockFloor: null,
  paused: false,
  lastPushedQty: null,
};
function setup() {
  const mothers: MotherProduct[] = [
    {
      id: "a",
      sku: "SUROOH-A-001",
      name: "Moeder A",
      onHand: 100,
      reserved: 0,
      safetyBuffer: 0,
      basePriceCents: 300,
    },
  ];
  const bolChild: ChildOffer = {
    ...base,
    id: "bol1",
    ean: "111",
    sellerAccount: "IBBO",
    recipe: [{ motherId: "a", qtyPerUnit: 1 }],
    priceCents: 1495,
  };
  const borvatChild: BorvatChild = {
    ...base,
    id: "bv1",
    ean: "222",
    sellerAccount: "BORVAT:borvat-store",
    recipe: [{ motherId: "a", qtyPerUnit: 6 }],
    priceCents: 999,
    channel: "BORVAT",
    storeSlug: "borvat-store",
    category: "kitchen_home_tools",
    reelRef: "reel-1",
    fulfilmentPath: "borvat_warehouse",
  };
  const storeChild: StoreChild = {
    ...base,
    id: "st1",
    ean: "333",
    sellerAccount: "SUROOH-STORE",
    recipe: [{ motherId: "a", qtyPerUnit: 2 }],
    priceCents: 1295,
    channel: "SUROOH_STORE",
    storeSlug: "surooh",
    listingName: "Product A 2-pack",
    listingImageUrl: null,
    paymentFeeCents: 35,
    shippingCostCents: 600,
  };
  const engine = new MotherStockEngine(mothers, [bolChild, borvatChild, storeChild], {
    scarcity: { mode: "fair", threshold: 20 },
  });
  engine.syncChildReferences();
  return { engine, bolChild, borvatChild, storeChild };
}

describe("bol + BORVAT + Surooh store share one mother", () => {
  test("sales across channels deduct mother; quantities mirror recipe", async () => {
    const { engine, bolChild, borvatChild, storeChild } = setup();
    expect(engine.offerAvailability(bolChild)).toBe(100);
    expect(engine.offerAvailability(borvatChild)).toBe(16);
    expect(engine.offerAvailability(storeChild)).toBe(50);
    await engine.reserve("111", 10, "BOL-1", "IBBO");
    const bv = new BorvatChannelAdapter(engine);
    await bv.importOrder(borvatChild, "BV-1", 5); // 5x6=30 pieces
    const st = new SuroohStoreAdapter(engine);
    await st.importOrder(storeChild, "ST-1", 10); // 10x2=20 pieces
    expect(engine.mother("a").reserved).toBe(60);
    expect(engine.available("a")).toBe(40);
    expect(engine.offerAvailability(bolChild)).toBe(40);
    bv.cancelOrder(borvatChild, "BV-1");
    expect(engine.available("a")).toBe(70);
    // sync payloads idempotent
    bv.pushInventory(borvatChild);
    bv.pushInventory(borvatChild);
    expect(bv.outbox).toHaveLength(1);
    expect(bv.outbox[0].body.motherReference).toBe("SUROOH-A-001");
    st.pushInventory(storeChild);
    expect(st.outbox[0].body.woocommerce).toMatchObject({ stock_quantity: 35 });
    expect(st.shippingMethod()).toBe("own_carrier");
  });

  test("fair scarcity across channels + losing flags", () => {
    const alloc = allocateAcrossChannels(10, [
      { channelId: "IBBO", demand: 10, guaranteedReserve: 3 },
      { channelId: "BORVAT", demand: 10 },
      { channelId: "SUROOH-STORE", demand: 10 },
    ]);
    const values = [...alloc.allocations.values()];
    expect(values.reduce((s, v) => s + v, 0)).toBe(10);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(4);
    const { engine, borvatChild, storeChild } = setup();
    // BORVAT 6-pack at 999: base 1800 + commission 8%+25=105 -> losing
    expect(borvatCommissionCents("kitchen_home_tools", 999)).toBe(105);
    const bv = new BorvatChannelAdapter(engine);
    expect(bv.losingFlag(borvatChild)).toEqual({ losing: true, marginCents: -906 });
    const st = new SuroohStoreAdapter(engine);
    // store 2-pack 1295 - base 600 - payment 35 - shipping 600 = 60
    expect(st.losingFlag(storeChild)).toEqual({ losing: false, marginCents: 60, missing: [] });
    expect(st.losingFlag({ ...storeChild, shippingCostCents: null }).losing).toBeNull();
  });
});
