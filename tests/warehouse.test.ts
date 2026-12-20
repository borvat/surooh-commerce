import { describe, expect, test } from "bun:test";
import {
  applyAutomationRules,
  canOperate,
  canPurchase,
  canSeeMargin,
  computeMargin,
  FakeShippingAdapter,
  poStatusAfterReceipt,
  reorderSuggestions,
  scanPack,
  scanPick,
  suggestedDisposition,
  validateReceiptQty,
  type PickLine,
} from "../src/lib/warehouse";

const lines = (): PickLine[] => [
  {
    component_id: "a",
    sku: "SKU-A",
    barcode: "8710000000017",
    quantity_required: 2,
    quantity_picked: 0,
    quantity_packed: 0,
  },
  {
    component_id: "b",
    sku: "SKU-B",
    barcode: null,
    quantity_required: 1,
    quantity_picked: 0,
    quantity_packed: 0,
  },
];

describe("roles", () => {
  test("operator vs purchasing vs margin visibility", () => {
    expect(canOperate("warehouse")).toBe(true);
    expect(canOperate("purchasing")).toBe(false);
    expect(canPurchase("purchasing")).toBe(true);
    expect(canSeeMargin("accounting")).toBe(true);
    expect(canSeeMargin("warehouse")).toBe(false);
    expect(canOperate("readonly")).toBe(false);
    expect(canOperate(null)).toBe(false);
  });
});

describe("automation rules", () => {
  const rules = [
    {
      id: "1",
      name: "BE via bpost",
      priority: 10,
      active: true,
      condition: { country: "BE" },
      action: { carrier: "bpost" as const, queue_priority: 50 },
    },
    {
      id: "2",
      name: "zwaar via DPD",
      priority: 20,
      active: true,
      condition: { min_lines: 5 },
      action: { carrier: "dpd" as const, split: true },
    },
    {
      id: "3",
      name: "uit",
      priority: 1,
      active: false,
      condition: {},
      action: { carrier: "dhl" as const },
    },
  ];
  test("first matching active rule wins", () => {
    const d = applyAutomationRules(rules, {
      channel_id: null,
      country: "BE",
      line_count: 1,
      weight_grams: 500,
    });
    expect(d.carrier).toBe("bpost");
    expect(d.queue_priority).toBe(50);
    expect(d.matched_rule).toBe("BE via bpost");
  });
  test("defaults by country when nothing matches", () => {
    expect(
      applyAutomationRules(rules, {
        channel_id: null,
        country: "NL",
        line_count: 1,
        weight_grams: null,
      }).carrier,
    ).toBe("postnl");
    expect(
      applyAutomationRules(rules, {
        channel_id: null,
        country: "DE",
        line_count: 1,
        weight_grams: null,
      }).carrier,
    ).toBe("dhl");
  });
  test("split rule for many lines", () => {
    const d = applyAutomationRules(rules, {
      channel_id: null,
      country: "NL",
      line_count: 6,
      weight_grams: null,
    });
    expect(d.split).toBe(true);
  });
});

describe("scan pick/pack", () => {
  test("barcode and sku scans complete the list", () => {
    const l = lines();
    expect(scanPick(l, "8710000000017").ok).toBe(true);
    expect(scanPick(l, "SKU-A").ok).toBe(true);
    const last = scanPick(l, "SKU-B");
    expect(last.ok && last.complete).toBe(true);
  });
  test("unknown and over-scan rejected", () => {
    const l = lines();
    expect(scanPick(l, "NOPE")).toEqual({ ok: false, reason: "unknown_code" });
    scanPick(l, "SKU-B");
    expect(scanPick(l, "SKU-B")).toEqual({ ok: false, reason: "already_complete" });
    expect(scanPick(l, "  ")).toEqual({ ok: false, reason: "empty" });
  });
  test("pack cannot exceed picked", () => {
    const l = lines();
    expect(scanPack(l, "SKU-A")).toEqual({ ok: false, reason: "already_complete" });
    scanPick(l, "SKU-A");
    expect(scanPack(l, "SKU-A").ok).toBe(true);
  });
});

describe("receiving", () => {
  test("partial then full status", () => {
    expect(poStatusAfterReceipt([{ quantity_ordered: 10, quantity_received: 0 }])).toBe("sent");
    expect(poStatusAfterReceipt([{ quantity_ordered: 10, quantity_received: 4 }])).toBe(
      "partially_received",
    );
    expect(poStatusAfterReceipt([{ quantity_ordered: 10, quantity_received: 10 }])).toBe(
      "received",
    );
  });
  test("over-receipt rejected", () => {
    expect(validateReceiptQty({ quantity_ordered: 10, quantity_received: 9 }, 2)).not.toBeNull();
    expect(validateReceiptQty({ quantity_ordered: 10, quantity_received: 9 }, 1)).toBeNull();
    expect(validateReceiptQty({ quantity_ordered: 10, quantity_received: 0 }, 0)).not.toBeNull();
  });
});

describe("returns, reorder, margin, shipping", () => {
  test("disposition suggestion by condition", () => {
    expect(suggestedDisposition("new")).toBe("restock");
    expect(suggestedDisposition("damaged")).toBe("dispose");
    expect(suggestedDisposition("used")).toBe("repair");
  });
  test("reorder only below safety stock, sorted", () => {
    const s = reorderSuggestions([
      { component_id: "a", sku: "A", available: 2, safety_stock: 10 },
      { component_id: "b", sku: "B", available: 20, safety_stock: 10 },
      { component_id: "c", sku: "C", available: 0, safety_stock: 5 },
    ]);
    expect(s.map((x) => x.sku)).toEqual(["A", "C"]);
    expect(s[0].suggested_qty).toBe(8);
  });
  test("margin null when cost missing, exact when complete", () => {
    const missing = computeMargin({
      revenue_cents: 2495,
      quantity: 1,
      unit_cost_cents: null,
      shipping_cents: 600,
      channel_fee_cents: 300,
    });
    expect(missing.margin_cents).toBeNull();
    expect(missing.missing).toContain("inkoopprijs");
    const ok = computeMargin({
      revenue_cents: 2495,
      quantity: 1,
      unit_cost_cents: 800,
      shipping_cents: 600,
      channel_fee_cents: 300,
    });
    expect(ok.margin_cents).toBe(795);
  });
  test("fake shipping is idempotent, no real label", async () => {
    const a = new FakeShippingAdapter();
    const r1 = await a.createShipment({
      order_id: "o1",
      carrier: "postnl",
      idempotency_key: "key-123456789",
    });
    const r2 = await a.createShipment({
      order_id: "o1",
      carrier: "postnl",
      idempotency_key: "key-123456789",
    });
    expect(r1).toEqual(r2);
    expect(r1.provider).toBe("fake");
    expect(r1.label_url).toBeNull();
  });
});

// Tenant isolation at the data layer is enforced by RLS policies in the
// migration (is_org_member read / can_operate / can_purchase write).
// Live two-org JWT proof remains «غير مثبت» until migration is applied
// to a staging project — see phase1-build report.
describe("migration guard", () => {
  test("phase1 migration has RLS and no seed data", async () => {
    const sql = await Bun.file(
      "supabase/migrations/20261219100000_borvat_warehouse_phase1.sql",
    ).text();
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("is_org_member(organization_id)");
    expect(sql.toLowerCase()).not.toContain("insert into public.warehouse_locations values");
    expect(sql).toContain("provider in ('fake','sendcloud')");
  });
});

test("scans progress to a second row of the same component and reject ambiguous codes", () => {
  const part = lines()[1]!;
  const rows = [{ ...part }, { ...part }];
  expect(scanPick(rows, part.sku)).toMatchObject({ ok: true, line_index: 0 });
  expect(scanPick(rows, part.sku)).toMatchObject({ ok: true, line_index: 1, complete: true });
  expect(scanPack(rows, part.sku)).toMatchObject({ ok: true, line_index: 0 });
  expect(scanPack(rows, part.sku)).toMatchObject({ ok: true, line_index: 1, complete: true });
  const conflict = lines();
  conflict[0]!.barcode = conflict[1]!.sku;
  expect(scanPick(conflict, conflict[1]!.sku).ok).toBe(false);
  expect(conflict.map((l) => l.quantity_picked)).toEqual([0, 0]);
});
