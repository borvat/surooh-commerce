import { describe, expect, test } from "bun:test";
import { MotherStockEngine, type ChildOffer, type MotherProduct } from "../src/lib/mother-stock";
import {
  accountingExport,
  apiMotherStock,
  auditReplay,
  backupExport,
  buildInvoice,
  can,
  carrierRule,
  conflictQueue,
  deadStock,
  Distribution,
  distributionSuggestion,
  lossAlerts,
  marginRow,
  pickWaves,
  renderTemplate,
  reorderForecast,
  ServiceInbox,
  stockHealthScore,
  supplierScorecard,
  WebhookOutbox,
} from "../src/lib/platform";

const base = {
  bolOfferId: "o",
  fulfillment: "FBR" as const,
  mappingStatus: "CONFIRMED" as const,
  stockCap: null,
  stockFloor: null,
  paused: false,
  lastPushedQty: null,
};
function engine() {
  const mothers: MotherProduct[] = [
    {
      id: "a",
      sku: "SUROOH-A-001",
      name: "A",
      onHand: 100,
      reserved: 0,
      safetyBuffer: 0,
      basePriceCents: 300,
    },
  ];
  const children: ChildOffer[] = [
    {
      ...base,
      id: "s1",
      ean: "111",
      sellerAccount: "IBBO",
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
      priceCents: 200,
    },
    {
      ...base,
      id: "s2",
      ean: "222",
      sellerAccount: "SOROH",
      mappingStatus: "PENDING",
      recipe: [{ motherId: "a", qtyPerUnit: 1 }],
      priceCents: 1495,
    },
  ];
  const e = new MotherStockEngine(mothers, children);
  e.syncChildReferences();
  return e;
}

describe("distribution/LVB", () => {
  test("transfer lifecycle + suggestion numbers", () => {
    const d = new Distribution();
    const t = d.plan("SUROOH-A-001", "warehouse", "LVB:IBBO", 50, 2);
    d.dispatch(t.id);
    expect(d.inTransitPieces("SUROOH-A-001")).toBe(50);
    d.receive(t.id);
    expect(d.inTransitPieces("SUROOH-A-001")).toBe(0);
    const s = distributionSuggestion({
      lvbStock: 20,
      dailySales: 5,
      targetCoverDays: 14,
      warehouseAvailable: 100,
      inTransit: 10,
    });
    expect(s.coverDays).toBe(4);
    expect(s.suggestedPieces).toBe(40); // 70-20-10
  });
});

describe("purchasing forecast + scorecard", () => {
  test("reorder point, MOQ rounding, urgency", () => {
    const f = reorderForecast({
      available: 30,
      inTransit: 0,
      dailySales: 5,
      leadTimeDays: 10,
      safetyDays: 4,
      moq: 50,
    });
    expect(f.reorderPoint).toBe(70);
    expect(f.orderQty).toBe(50); // need 40 -> MOQ 50
    expect(f.daysUntilStockout).toBe(6);
    expect(f.urgent).toBe(true);
  });
  test("supplier scorecard ranks", () => {
    const rows = supplierScorecard([
      { supplier: "X", orders: 10, onTime: 9, defects: 5, units: 1000, priceScore: 80 },
      { supplier: "Y", orders: 10, onTime: 5, defects: 50, units: 1000, priceScore: 95 },
    ]);
    expect(rows[0]?.supplier).toBe("X");
    expect(rows[0]?.onTimePct).toBe(90);
  });
});

describe("VAT/OSS invoices + accounting export", () => {
  test("NL 21% and BE OSS split exact", () => {
    const nl = buildInvoice("2026-001", "IBBO", "NL", [
      { description: "Product", qty: 2, unitPriceInclVatCents: 1210, vatRatePct: 21 },
    ]);
    expect(nl.grossCents).toBe(2420);
    expect(nl.netCents).toBe(2000);
    expect(nl.vatCents).toBe(420);
    expect(nl.oss).toBe(false);
    const be = buildInvoice("2026-002", "IBBO", "BE", [
      { description: "Product", qty: 1, unitPriceInclVatCents: 1210, vatRatePct: 21 },
    ]);
    expect(be.oss).toBe(true);
    expect(accountingExport([nl], "exact")).toContain("20.00");
    expect(accountingExport([be], "moneybird")).toContain('"oss": true');
    expect(() => buildInvoice("x", "IBBO", "XX", [])).toThrow("غير مثبت");
  });
});

describe("margin + loss alerts", () => {
  test("profit exact; missing inputs null", () => {
    const r = marginRow("IBBO:111", {
      units: 10,
      priceCents: 1495,
      unitCostCents: 300,
      commissionPct: 10,
      shippingCents: 600,
      returnsCents: 100,
    });
    expect(r.revenueCents).toBe(14950);
    expect(r.profitCents).toBe(14950 - 3000 - 1495 - 6000 - 1000);
    expect(
      marginRow("x", {
        units: 1,
        priceCents: 100,
        unitCostCents: null,
        commissionPct: 10,
        shippingCents: 1,
        returnsCents: 1,
      }).profitCents,
    ).toBeNull();
  });
  test("losing child alert from mother base", () => {
    const alerts = lossAlerts(engine());
    expect(alerts.length).toBe(1);
    expect(alerts[0]?.lossPerSaleCents).toBe(100); // 300 base - 200 price
  });
});

describe("pick waves + carrier rules", () => {
  test("waves grouped by carrier, capped", () => {
    expect(carrierRule("BE", 500).carrier).toBe("bpost");
    const waves = pickWaves(
      Array.from({ length: 7 }, (_, i) => ({
        orderId: `O${i}`,
        account: "IBBO",
        country: "NL",
        weightGrams: 500,
        lines: 1,
      })),
      3,
    );
    expect(waves.map((w) => w.orderIds.length)).toEqual([3, 3, 1]);
  });
});

describe("email + service inbox", () => {
  test("templates render, ticket lifecycle", () => {
    const m = renderTemplate("shipped", {
      orderId: "ORD-1",
      tracking: "SIM123",
      carrier: "PostNL",
    });
    expect(m.subject).toContain("ORD-1");
    expect(m.body).toContain("SIM123");
    const inbox = new ServiceInbox();
    const t = inbox.open("IBBO", "ORD-1", "Waar is mijn pakket?");
    inbox.answer(t.id);
    inbox.close(t.id);
    expect(t.state).toBe("closed");
  });
});

describe("admin/roles/audit/api/webhooks", () => {
  test("role gates", () => {
    expect(can("warehouse", "pick")).toBe(true);
    expect(can("warehouse", "invoices")).toBe(false);
    expect(can("owner", "anything")).toBe(true);
    expect(can("readonly", "view")).toBe(true);
  });
  test("webhook outbox simulated + api read model", async () => {
    const e = engine();
    await e.reserve("111", 5, "ORD-9", "IBBO");
    const api = apiMotherStock(e);
    expect(api[0]?.available).toBe(95);
    const wh = new WebhookOutbox();
    wh.emit("stock.changed", { sku: "SUROOH-A-001", available: 95 });
    expect(wh.dispatchSimulated()).toBe(1);
    expect(wh.dispatchSimulated()).toBe(0);
  });
});

describe("additional proposals", () => {
  test("health, dead stock, conflict queue, replay, backup", async () => {
    expect(
      stockHealthScore({
        available: 100,
        reserved: 0,
        dailySales: 5,
        losingChildren: 0,
        conflicts: 0,
      }).label,
    ).toBe("gezond");
    expect(
      stockHealthScore({
        available: 0,
        reserved: 0,
        dailySales: 5,
        losingChildren: 2,
        conflicts: 1,
      }).score,
    ).toBe(20);
    const dead = deadStock([{ sku: "OLD", onHand: 50, lastSaleDaysAgo: 120, basePriceCents: 300 }]);
    expect(dead[0]?.tiedCapitalCents).toBe(15000);
    const e = engine();
    expect(conflictQueue(e.children).length).toBe(1); // PENDING child
    await e.reserve("111", 5, "ORD-10", "IBBO");
    e.ship("ORD-10", "111");
    const replay = auditReplay(e, new Map([["a", 100]]));
    expect(replay[0]).toEqual({ sku: "SUROOH-A-001", onHand: 95, replayed: 95, matches: true });
    expect(JSON.parse(backupExport(e)).mothers.length).toBe(1);
  });
});

import { bolOrderToImport, effectiveCommissionPct } from "../src/lib/bol-shape";
describe("bol MCP shapes (grounded live 2026-12-19)", () => {
  test("order mapping FBR in, FBB out; commission effective %", () => {
    const o = bolOrderToImport("IBBO", {
      orderId: "C000EXAMPLE",
      placedAt: "2026-12-19T07:27:00+01:00",
      fulfilmentMethod: "FBR",
      items: [{ ean: "8721033110796", quantity: 1 }],
    });
    expect(o?.lines[0]?.ean).toBe("8721033110796");
    expect(
      bolOrderToImport("IBBO", { orderId: "x", placedAt: "", fulfilmentMethod: "FBB", items: [] }),
    ).toBeNull();
    // Real read: heater EAN commission 13% + fixed 1.15 at EUR40 -> 15.88% effective
    expect(
      effectiveCommissionPct(
        {
          ean: "8785303912824",
          condition: "NEW",
          unitPrice: 40,
          fixedAmount: 1.15,
          percentage: 13,
          totalCost: 6.35,
        },
        4000,
      ),
    ).toBe(15.88);
  });
});
