import { test, expect } from "bun:test";
import { approvedReader } from "../src/lib/bol-reader.server";
import {
  invoiceRows,
  invoiceWindows,
  normalizeInvoice,
  normalizedFees,
  normalizeReturn,
  normalizeShipment,
  collectSourcePages,
} from "../src/lib/bol-records";
import { lineCommissionCents } from "../src/lib/bol-order-items";
import { existingShippingLabel, callBolMcpTool } from "../src/lib/bol-mcp.server";
import { unknownOrders } from "../src/lib/commerce";
import { shipmentView } from "../src/lib/order-view";

test("Only a previously identified, connected channel is readable outside isolation", () => {
  const c = {
    id: "A",
    active: true,
    status: "connected",
    provider: "bol",
    retailer_name: "IBBO",
    retailer_info: null,
    retailer_synced_at: "2026-03-01",
    is_demo: false,
  };
  expect(approvedReader(c, {})).toBe(true);
  expect(approvedReader(c, { BOL_READ_CHANNEL_ID: "B" })).toBe(false);
  expect(approvedReader(c, { VITE_ISOLATED_DEMO: "true" })).toBe(false);
  for (const fields of [
    { is_demo: true },
    { active: false },
    { retailer_info: { displayName: "other" } },
    { retailer_name: "Example" },
    { retailer_synced_at: null },
    { status: "paused" },
    { provider: "other" },
  ])
    expect(approvedReader({ ...c, ...fields }, {})).toBe(false);
});
test("Invoice list matches the public v10 example with a signed payable amount and an epoch timestamp", () => {
  const inv = {
    invoiceId: "ABC",
    issueDate: 1525125600,
    invoiceType: "ALL_IN_ONE",
    legalMonetaryTotal: { payableAmount: { amount: -1336.3, currencyID: "EUR" } },
  };
  const page = { invoiceListItems: [inv] };
  for (const raw of [
    page,
    [inv],
    btoa(JSON.stringify(page)),
    JSON.stringify(page),
    { invoices: [inv] },
  ]) {
    const parsed = invoiceRows(raw).map(normalizeInvoice);
    expect(parsed[0]?.amountCents).toBe(-133630);
    expect(parsed[0]?.occurredAt).toEqual(new Date(1525125600000).toISOString());
  }
  expect(invoiceRows({ invoiceListItems: [] })).toEqual([]);
  expect(normalizeInvoice({ invoiceId: 1, issueDate: 1525125600000 }).amountCents).toBeNull();
  expect(() => invoiceRows({ message: "not a list" })).toThrow();
  expect(() =>
    normalizeInvoice({ id: "ABC", amount: { currencyID: "GBP", amount: 19 } }),
  ).toThrow();
  expect(() => normalizeInvoice({ invoiceId: "ABC", issueDate: "unknown" })).toThrow();
});
test("Six contiguous windows end on the current Amsterdam trading day, including DST", () => {
  const windows = invoiceWindows(new Date("2026-07-01T22:30:00Z"));
  expect(windows).toHaveLength(6);
  expect(windows[0]!.periodEndDate).toBe("2026-07-02");
  for (const [index, w] of windows.entries()) {
    expect((Date.parse(w.periodEndDate) - Date.parse(w.periodStartDate)) / 86400000).toBe(30);
    if (index)
      expect(Date.parse(windows[index - 1]!.periodStartDate) - Date.parse(w.periodEndDate)).toBe(
        86400000,
      );
  }
});
test("Bulk fee quotes match EAN, condition and unit price, independent of order; actual order commission is per line", () => {
  const query = [
    { ean: "abc", condition: "NEW", unitPrice: 10, offer: "A" },
    { ean: "abc", condition: "GOOD", unitPrice: 10, offer: "B" },
  ];
  const result = normalizedFees(query, {
    commissions: [
      { ...query[1], totalCost: 1.55 },
      { ...query[0], totalCost: 2.1 },
    ],
  });
  expect(result.map((r) => r.cents)).toEqual([210, 155]);
  expect(lineCommissionCents({ quantity: 10, commission: 5.18 }, 250)).toBe(518);
  expect(
    lineCommissionCents({ quantity: 10, quantityCancelled: 2, commission: 5.18 }, null),
  ).toBeNull();
  expect(lineCommissionCents({ quantity: 10 }, 250)).toBe(2500);
});
test("A list refresh does not lose a previous shipment label, tracking or delivery scan", () => {
  const prior = {
    shipmentId: "1",
    order: { orderId: "A" },
    transport: {
      transportId: "T",
      trackAndTrace: "123",
      shippingLabelId: "old",
      transportEvents: [{ eventCode: "DELIVERED_AT_CUSTOMER" }],
    },
  };
  expect(shipmentView(normalizeShipment({ shipmentId: "1" }, prior) as never).label).toBe("old");
  expect(
    normalizeShipment(
      { shipmentId: "1", transport: { transportId: "T2" } },
      { ...prior, _detailAt: "2026-03-01" },
    ).raw._detailAt,
  ).toBeNull();
  const list = normalizeShipment({ shipmentId: "1", transport: { transportId: "T" } }, prior);
  expect(shipmentView(list as never)).toMatchObject({
    tracking: "123",
    ref: "A",
    label: "old",
    delivered: true,
  });
  expect(
    shipmentView(
      normalizeShipment({ shipmentId: "1", transport: { transportId: "new" } }, prior) as never,
    ).label,
  ).toBeNull();
  expect(normalizeReturn({ returnId: "A", returnItems: [{ handled: true }] }).status).toBe(
    "handled",
  );
});
test("No page cap; repeated or missing list cannot be mistaken for an empty source", async () => {
  const entries = await collectSourcePages(
    "inventory",
    async (p) => ({
      inventory: Array.from({ length: p <= 48 ? 50 : 9 }, (_, i) => ({ id: p * 100 + i })),
    }),
    (r) => String(r["id"]),
  );
  expect(entries).toHaveLength(2409);
  await expect(
    collectSourcePages(
      "inventory",
      async () => ({}),
      () => "",
    ),
  ).rejects.toThrow("Missing");
  await expect(
    collectSourcePages(
      "inventory",
      async () => ({ inventory: Array(50).fill({ id: "1" }) }),
      () => "1",
    ),
  ).rejects.toThrow("Repeated");
  const channel = {
    organization_id: "A",
    provider: "bol",
    is_demo: false,
    last_order_sync_at: null,
  };
  expect(unknownOrders([{ ...channel, status: "draft" }], "bol", "")).toBe(false);
  expect(unknownOrders([{ ...channel, status: "connected" }], "bol", "")).toBe(true);
  expect(unknownOrders([{ ...channel, status: "connected" }], "manual", "")).toBe(false);
});
test("Only an existing shipping label PDF is read, and a deadline can prevent a new request", async () => {
  let calls = 0;
  const send = async (url: string, init: RequestInit) => {
    calls++;
    expect(url).toBe("https://api.bol.com/retailer/shipping-labels/123");
    expect(init.method).toBe("GET");
    expect(new Headers(init.headers).get("accept")).toBe("application/vnd.retailer.v10+pdf");
    return new Response("%PDF-1.6 test");
  };
  expect((await existingShippingLabel("isolated", "123", send as never)).length).toBeGreaterThan(5);
  await expect(existingShippingLabel("isolated", "not a label", send as never)).rejects.toThrow();
  await expect(
    callBolMcpTool("isolated", "get_retailer_information", {}, send as never, undefined, {
      until: Date.now() - 1,
    }),
  ).rejects.toThrow();
  expect(calls).toBe(1);
});
