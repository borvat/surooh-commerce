import { describe, expect, test } from "bun:test";
import {
  BolLabelService,
  bulkPurchaseLabels,
  filterDeliveryOptions,
  marginAfterLabel,
  pickDeliveryOption,
  resolveShippingMethod,
  type DeliveryOption,
  type LabelOrderContext,
} from "../src/lib/bol-labels";

const ctx = (over: Partial<LabelOrderContext> = {}): LabelOrderContext => ({
  sellerAccount: "IBBO",
  bolOrderId: "1234567890",
  orderItems: [{ orderItemId: "item-1" }],
  fulfilmentMethod: "FBR",
  distributionParty: "RETAILER",
  destinationCountry: "NL",
  pickupPoint: false,
  timeFrameType: "REGULAR",
  accountDefaultMethod: "bol_label",
  vvbRegistered: null,
  ...over,
});
const opt = (over: Partial<DeliveryOption> = {}): DeliveryOption => ({
  shippingLabelOfferId: "offer-1",
  labelPriceCents: 590,
  validUntilDate: "2026-12-20",
  transporterCode: "TNT",
  labelType: "PARCEL",
  recommended: true,
  destinationCountries: ["NL", "BE"],
  packageRestrictions: { maxWeightGrams: 23000, maxLengthCm: 100 },
  ...over,
});

describe("method resolution", () => {
  test("LVB/FBB needs no label; VVB order forced; choice otherwise", () => {
    expect(resolveShippingMethod(ctx({ fulfilmentMethod: "FBB" })).method).toBe("lvb");
    expect(resolveShippingMethod(ctx({ distributionParty: "BOL" })).method).toBe("vvb");
    expect(resolveShippingMethod(ctx({ orderMethodOverride: "own_carrier" })).method).toBe(
      "own_carrier",
    );
    // VVB chosen but registration unproven -> regular bol label fallback
    expect(resolveShippingMethod(ctx({ orderMethodOverride: "vvb" })).method).toBe("bol_label");
    expect(
      resolveShippingMethod(ctx({ orderMethodOverride: "vvb", vvbRegistered: true })).method,
    ).toBe("vvb");
  });
});

describe("delivery options filtering", () => {
  test("NL->BE cross-border, pickup and evening parcel-only, FBB none", () => {
    const options = [
      opt({ shippingLabelOfferId: "nl-only", destinationCountries: ["NL"] }),
      opt({ shippingLabelOfferId: "be-ok", destinationCountries: ["NL", "BE"] }),
      opt({ shippingLabelOfferId: "mailbox", labelType: "MAILBOX", recommended: false }),
      opt({ shippingLabelOfferId: "evening", eveningOnly: true, recommended: false }),
    ];
    const be = filterDeliveryOptions(options, ctx({ destinationCountry: "BE" }));
    expect(be.map((o) => o.shippingLabelOfferId)).toEqual(["be-ok", "mailbox", "evening"]);
    const pickup = filterDeliveryOptions(options, ctx({ pickupPoint: true }));
    expect(pickup.some((o) => o.labelType === "MAILBOX")).toBe(false);
    const evening = filterDeliveryOptions(options, ctx({ timeFrameType: "EVENING" }));
    expect(evening.map((o) => o.shippingLabelOfferId)).toEqual(["evening"]);
    expect(filterDeliveryOptions(options, ctx({ fulfilmentMethod: "FBB" }))).toEqual([]);
    expect(pickDeliveryOption(be)?.shippingLabelOfferId).toBe("be-ok");
  });
});

describe("simulated purchase, idempotency, charge at ship", () => {
  test("reprint same label, charge once at shipment registration", () => {
    const svc = new BolLabelService();
    const c = ctx();
    const label = svc.purchase(c, opt());
    expect(label.createPayload).toEqual({
      orderItems: [{ orderItemId: "item-1" }],
      shippingLabelOfferId: "offer-1",
    });
    expect(svc.purchase(c, opt()).shippingLabelId).toBe(label.shippingLabelId);
    svc.reprint(label.shippingLabelId);
    svc.reprint(label.shippingLabelId);
    expect(label.printCount).toBe(2);
    expect(svc.totalChargedCents()).toBe(0);
    const payload = svc.shipPayload(c, label);
    expect(payload.shippingLabelId).toBe(label.shippingLabelId);
    expect(payload.transport).toBeUndefined();
    svc.shipPayload(c, label);
    expect(svc.totalChargedCents()).toBe(590);
  });
  test("VVB order cannot ship with own carrier; regular can", () => {
    const svc = new BolLabelService();
    expect(() =>
      svc.ownCarrierShipPayload(ctx({ distributionParty: "BOL" }), "DPD", "X"),
    ).toThrow();
    const p = svc.ownCarrierShipPayload(ctx(), "DPD", "X123");
    expect(p.transport).toEqual({ transporterCode: "DPD", trackAndTrace: "X123" });
    expect(p.shippingLabelId).toBeUndefined();
  });
});

describe("bulk queue failure isolation + margin", () => {
  test("one account fails, others print; label price in margin", () => {
    const svc = new BolLabelService();
    svc.failAccount("SOROH");
    const jobs = [
      { ctx: ctx({ bolOrderId: "1" }), option: opt() },
      { ctx: ctx({ bolOrderId: "2", sellerAccount: "SOROH" }), option: opt() },
      { ctx: ctx({ bolOrderId: "3" }), option: opt({ labelPriceCents: 443 }) },
    ];
    const results = bulkPurchaseLabels(svc, jobs);
    expect(results.map((r) => r.ok)).toEqual([true, false, true]);
    expect(
      marginAfterLabel({
        revenueCents: 4000,
        productCostCents: 1200,
        commissionCents: 635,
        labelPriceCents: 590,
      }).marginCents,
    ).toBe(1575);
    expect(
      marginAfterLabel({
        revenueCents: 4000,
        productCostCents: 1200,
        commissionCents: 635,
        labelPriceCents: null,
      }),
    ).toEqual({ marginCents: null, missing: ["labelprijs"] });
  });
});
