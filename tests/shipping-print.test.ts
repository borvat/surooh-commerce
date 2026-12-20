import { test, expect } from "bun:test";
import type { Line, RecordRow, Sale } from "../src/lib/commerce";
import { normalizeShipment } from "../src/lib/bol-records";
import { packRows, attachShipping } from "../src/lib/order-view";
import { shippingGroups, pendingPackingLines } from "../src/lib/shipping-print";

const line = {
  line_ref: "1",
  workflow_id: "sale",
  order_qty: 5,
  cancelled_units: 1,
  units_shipped: 3,
  units_held: 1,
  stock_recipe: [{ id: "p", name: "Pack", sku: "P", pieces: 6 }],
} as unknown as Line;
const order = {
  source: "bol",
  active: true,
  open: true,
  org: "A",
  ref: "REF",
  id: "account:REF",
  record: { inventory_status: "applied" },
  workflow: { id: "sale" },
  lines: [{ snapshot: line }],
} as Sale;
function shipment(label: string, units?: number) {
  return {
    id: label,
    channel_id: "account",
    organization_id: "A",
    raw: {
      order: { orderId: "REF" },
      transport: { shippingLabelId: label },
      shipmentItems: [{ orderItemId: "1", quantityShipped: units }],
    },
  } as unknown as RecordRow;
}
function groups(...rows: RecordRow[]) {
  return shippingGroups(attachShipping([order], rows)[0]!);
}
test("Split shipments print their own snapshot units and omit the held and cancelled packs", () => {
  const ready = groups(shipment("L1", 1), shipment("L2", 2));
  expect(ready.map((g) => [g.label, packRows(g.lines)[0]!.pieces])).toEqual([
    ["L1", 6],
    ["L2", 12],
  ]);
  expect(packRows(pendingPackingLines(order, [line]))[0]!.pieces).toBe(6);
  expect(packRows(groups(shipment("L"))[0]!.lines)[0]!.pieces).toBe(18);
});
test("A missing, ambiguous, repeated or cross-company label cannot be assembled", () => {
  expect(groups(shipment("L1"), shipment("L2", 1))).toEqual([]);
  expect(groups(shipment("L1", 1), shipment("L1", 2))).toEqual([]);
  expect(groups(shipment("L1", 4))).toEqual([]);
  expect(groups(shipment("L1", 2))).toEqual([]);
  expect(groups({ ...shipment("L1"), organization_id: "B" })).toEqual([]);
  expect(groups({ ...shipment("L1"), channel_id: "other" })).toEqual([]);
  expect(groups(shipment("", 3))).toEqual([]);
});
test("Shipment list keeps quantities by item id without persisting address details", () => {
  const previous = {
    shipmentId: "1",
    shipmentDetails: { city: "Synthetic" },
    billingDetails: { email: "lab@example.test" },
    shipmentItems: [
      { orderItemId: "1", quantityShipped: 1 },
      { orderItemId: "2", quantityShipped: 7 },
    ],
  };
  const entry = normalizeShipment(
    { shipmentId: "1", shipmentItems: [{ orderItemId: "2", ean: "ITEM" }] },
    previous,
  );
  expect(entry.raw.shipmentItems).toEqual([{ orderItemId: "2", quantityShipped: 7, ean: "ITEM" }]);
  expect(entry.raw).not.toHaveProperty("shipmentDetails");
  expect(entry.raw).not.toHaveProperty("billingDetails");
});

import { orderObservation } from "../src/lib/bol-order-items";
import { orderFilter } from "../src/lib/order-view";
import { normalizeReturn } from "../src/lib/bol-records";
test("Order search uses the buyer label and every parcel without retaining contact details", () => {
  const row = { orderId: "REF" };
  const detail = {
    ...row,
    shipmentDetails: {
      firstName: "  اسم  ",
      surname: "اختبار",
      city: "City",
      email: "sample@example.test",
    },
    billingDetails: { company: "Test Co" },
  };
  const lean = orderObservation({}, row, detail, []);
  expect(lean.customerName).toBe("اسم اختبار");
  expect(lean).not.toHaveProperty("shipmentDetails");
  expect(lean).not.toHaveProperty("billingDetails");
  const raw = orderObservation(lean, row, undefined, []);
  const orders = attachShipping(
    [{ ...order, record: { ...order.record!, raw } }],
    ["TR1", "TR2"].map((n) => ({
      ...shipment(n),
      raw: { order: { orderId: "REF" }, transport: { trackAndTrace: n } },
    })),
  );
  expect(orderFilter(orders, { query: "اسم اختبار" })).toHaveLength(1);
  expect(orderFilter(orders, { query: "TR2" })).toHaveLength(1);
  expect(orderFilter(orders, { query: "sample@example.test" })).toHaveLength(0);
  const ret = normalizeReturn({
    returnId: "1",
    returnItems: [
      {
        rmaId: "a",
        returnReason: { mainReason: "size", customerComments: "free" },
        customerDetails: { email: "lab@example.test" },
      },
    ],
  });
  expect(ret.raw.returnItems[0]).toEqual({ rmaId: "a", returnReason: { mainReason: "size" } });
});
