import { describe, expect, test } from "bun:test";
import {
  BolWritePlanner,
  planLabelWrite,
  planPriceWrite,
  planStockWrite,
} from "../src/lib/bol-write-dryrun";
import { accountingExport, buildInvoice } from "../src/lib/platform";

describe("bol write dry-run + kill switch", () => {
  test("payloads/diffs exact, price floor blocks, execute always blocked", async () => {
    const planner = new BolWritePlanner();
    const writes = planner.preview([
      planStockWrite({ sellerAccount: "IBBO", offerId: "o1", currentQty: 90, targetQty: 77 }),
      planPriceWrite({
        sellerAccount: "IBBO",
        offerId: "o1",
        currentCents: 1495,
        targetCents: 1395,
        floorCents: 1289,
      }),
      planLabelWrite({
        sellerAccount: "IBBO",
        orderItems: [{ orderItemId: "item-1" }],
        shippingLabelOfferId: "sim-tnt-parcel",
      }),
    ]);
    expect(writes[0].payload).toEqual({ amount: 77, managedByRetailer: true });
    expect(writes[0].diff).toBe("stock 90 -> 77");
    expect(writes[2].endpoint).toBe("/retailer/shipping-labels");
    expect(() =>
      planPriceWrite({
        sellerAccount: "IBBO",
        offerId: "o1",
        currentCents: 999,
        targetCents: 900,
        floorCents: 1289,
      }),
    ).toThrow();
    await expect(planner.execute(writes)).rejects.toThrow("BOL_WRITE_ENABLED=false");
    expect(planner.audit.filter((a) => a.outcome === "blocked_kill_switch")).toHaveLength(3);
  });
});

describe("accounting export validation (files only)", () => {
  test("invoice totals + Exact/e-Boekhouden/Moneybird shapes parse", () => {
    const invoice = buildInvoice("INV-1", "IBBO", "BE", [
      { description: "Product A", qty: 2, unitPriceInclVatCents: 1210, vatRatePct: 21 },
    ]);
    expect(invoice.grossCents).toBe(2420);
    expect(invoice.netCents).toBe(2000);
    expect(invoice.oss).toBe(true);
    for (const target of ["exact", "eboekhouden", "moneybird"] as const) {
      const out = accountingExport([invoice], target);
      expect(typeof out).toBe("string");
      expect(out.length).toBeGreaterThan(10);
      expect(out).toContain("INV-1");
    }
  });
});
