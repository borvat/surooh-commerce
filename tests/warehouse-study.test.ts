import { describe, expect, test } from "bun:test";
import {
  csvEscape,
  toCsv,
  childQuantity,
  childSku,
  compositeQuantity,
  marginState,
  packbonFinalPieces,
  platformCode,
  transferPlan,
  aggregateByMother,
} from "../src/lib/warehouse-study";
describe("warehouse study mothers", () => {
  test("CSV text stays literal including formula prefixes and quoted returns", () => {
    for (const text of [
      "=1+1",
      "   @SUM(A2)",
      "\t+3",
      "-1+2",
      "\n=2",
      "＋7+1",
      "－SUM(A2)",
      "＝1+1",
      "＠x",
    ])
      expect(csvEscape(text).replace(/^"/, "")).toStartWith("'");
    expect(toCsv(["item", "balance"], [['a,"\rb', -5]])).toBe('item,balance\n"a,""\rb",-5');
    expect(csvEscape("-12.50")).toBe("-12.50");
    expect(csvEscape("SRH-000001")).toBe("SRH-000001");
  });
  test("platform code and SKU-X", () => {
    expect(platformCode(123)).toBe("SRH-000123");
    expect(childSku("ABC", 1)).toBe("ABC");
    expect(childSku("ABC", 6)).toBe("ABC-X6");
  });
  test("mother base quantity mirrors children, pack divides", () => {
    const m = { id: "1", sku: "T", name: "منشفة", onHand: 500 };
    expect(childQuantity(m, 1)).toBe(500);
    expect(childQuantity(m, 2)).toBe(250);
    expect(childQuantity({ ...m, onHand: 100 }, 6)).toBe(16);
  });
  test("composite complete packs from weakest, no own stock", () => {
    expect(
      compositeQuantity([
        { mother: { id: "a", sku: "A", name: "طباخ", onHand: 10 }, qtyPerUnit: 1 },
        { mother: { id: "b", sku: "B", name: "مربيج", onHand: 3 }, qtyPerUnit: 1 },
        { mother: { id: "c", sku: "C", name: "ساعة", onHand: 5 }, qtyPerUnit: 1 },
      ]),
    ).toBe(3);
  });
  test("margin red/review never stops", () => {
    expect(
      marginState({ id: "1", sku: "A", name: "A", onHand: 1, basePriceCents: 1000 }).state,
    ).toBe("review");
    expect(
      marginState({
        id: "1",
        sku: "A",
        name: "A",
        onHand: 1,
        basePriceCents: 1000,
        purchasePriceCents: 900,
        shippingCents: 100,
        commissionCents: 100,
      }).state,
    ).toBe("red");
  });
  test("transfer last child retires, packbon final, aggregate", () => {
    expect(
      transferPlan(
        [{ id: "c1", motherId: "m", ean: "1", sellerAccount: "IBBO", piecesFromMother: 1 }],
        "c1",
      ).retireOldMother,
    ).toBe(true);
    expect(packbonFinalPieces(2, 6)).toBe(12);
    expect(
      aggregateByMother([
        { motherId: "m", quantity: 2 },
        { motherId: "m", quantity: 3 },
      ])[0]?.quantity,
    ).toBe(5);
  });
});
