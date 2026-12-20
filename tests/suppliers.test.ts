import { test, expect } from "bun:test";
import { comparison, invoiceCSV, sumLines } from "../src/lib/suppliers";
import type { Price } from "../src/lib/commerce";
test("compare current quotes only, flag a change since the preceding price", () => {
  const prices = [
    ["a", 100, 1],
    ["a", 350, 2],
    ["b", 200, 2],
  ].map(([supplier_id, unit_price_cents, n]) => ({
    id: String(supplier_id) + n,
    mother_id: "m",
    supplier_id,
    unit_price_cents,
    created_at: "2026-04-0" + n,
  })) as Price[];
  const rows = comparison(prices, "m");
  expect(rows.length).toBe(2);
  expect(rows[0]?.latest.supplier_id).toBe("b");
  expect(rows[1]?.changed).toBe(true);
});
test("manual and structured supplier bills use the same integer minor units", () => {
  const items = [
    { id: "a", sku: "SKU-1", platform_code: "ID1" },
    { id: "b", sku: "SKU-2", platform_code: "ID2" },
  ];
  const text =
    "\uFEFFsku;quantity;unit_price;shipping_type\r\nSKU-1;3;2,25;pakket\r\nID2;1;1.50;brievenbus";
  expect(sumLines(invoiceCSV(text, items))).toBe(825);
  expect(() => invoiceCSV(text.replace("ID2", "ID1"), items)).toThrow();
  expect(() => invoiceCSV(text.replace("ID2", "unknown"), items)).toThrow();
  expect(() => invoiceCSV(text.replace("2,25", "2,251"), items)).toThrow();
});
