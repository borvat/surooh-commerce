import { describe, expect, test } from "bun:test";
import {
  bolBannerText,
  canManageBol,
  pickSameValueTestOffer,
  isBolConnected,
} from "../src/lib/bol-connect";

describe("bol connect form helpers", () => {
  test("banner reflects env", () => {
    expect(bolBannerText(true)).toContain("للمخزون فقط");
    expect(bolBannerText(false)).toContain("القراءة فقط");
  });
  test("owner-only, first claim on ownerless org", () => {
    expect(canManageBol(["owner"], "warehouse")).toBe(false);
    expect(canManageBol(["owner"], "admin")).toBe(true);
    expect(canManageBol([], null)).toBe(true);
    expect(canManageBol(["warehouse"], null)).toBe(true);
  });
  test("same-value target prefers zero-stock FBR", () => {
    const rows = [
      { external_offer_id: "a", external_ean: "1", bol_stock: 5, fulfillment_method: "FBR" },
      { external_offer_id: "b", external_ean: "2", bol_stock: 0, fulfillment_method: "FBB" },
      { external_offer_id: "c", external_ean: "3", bol_stock: 0, fulfillment_method: "FBR" },
    ];
    expect(pickSameValueTestOffer(rows)?.external_offer_id).toBe("c");
    expect(pickSameValueTestOffer([])).toBeNull();
  });
  test("verified credentials count as connected even if status lagged", () => {
    expect(isBolConnected("not_connected", "verified")).toBe(true);
    expect(isBolConnected("connected", "saved")).toBe(true);
    expect(isBolConnected("error", "error")).toBe(false);
    expect(isBolConnected(null, null)).toBe(false);
  });
});
