import { test, expect } from "bun:test";
import type { Sale } from "../src/lib/commerce";
import { financialReport, type Inspection } from "../src/lib/finance-report";
const now = new Date("2026-03-29T12:00Z");
const item = {
  key: "m",
  units: 2,
  pieces: 12,
  purchase: 400,
  amount: 1400,
  commission: 100,
  shipping: 100,
  snapshot: { id: "line" },
};
const sale = {
  at: "2026-03-28T23:10:00Z",
  stage: "shipped",
  lines: [item],
  source: "bol",
  active: true,
  amount: 1400,
  org: "org",
  channel: "bol",
} as unknown as Sale;
const move = {
  organization_id: "org",
  created_at: "2026-03-29T18:00Z",
  outcome: "restock",
  quantity: 1,
  workflow_line_id: "line",
} as Inspection;
const today = { period: "today" };
test("a sale and an inspected return post once on their own Amsterdam calendar days", () => {
  const r = financialReport([sale], [move], today, now);
  expect(r.amount).toBe(1400);
  expect(r.profit).toBe(300);
  expect(r.products[0]?.profit).toBe(300);
  const next = { ...move, created_at: "2026-03-29T22:00Z" };
  expect(financialReport([sale], [next], today, now).profit).toBe(800);
  expect(financialReport([sale], [next], today, new Date(next.created_at)).profit).toBe(-500);
  expect(financialReport([sale], [{ ...move, outcome: "dispose" }], today, now).profit).toBe(100);
  expect(financialReport([sale], [move], { ...today, org: "other" }, now).orders.length).toBe(0);
});
test("manual return in the sale period avoids subtracting both sale and refund", () => {
  const returned = {
    ...sale,
    active: false,
    stage: "returned",
    source: "manual",
    workflow: { updated_at: move.created_at, return_outcome: "restock" },
  } as Sale;
  const r = financialReport([returned], [], today, now);
  expect(r.profit).toBe(-200);
  expect(r.refunded).toBe(1400);
  expect(financialReport([{ ...returned, stage: "cancelled" }], [], today, now).amount).toBe(0);
  expect(
    financialReport([{ ...sale, lines: [{ ...sale.lines[0]!, purchase: null }] }], [], today, now)
      .profit,
  ).toBeNull();
});

test("partial inspections sum to the original amount even for fractional cents", () => {
  const third = {
    ...sale,
    amount: 100,
    lines: [{ ...sale.lines[0]!, amount: 100, units: 3, commission: 0, shipping: 0, purchase: 60 }],
  };
  const rows = ["a", "c", "b"].map((id) => ({ ...move, id }));
  const report = financialReport([third], rows, today, now);
  expect(report.refunded).toBe(100);
  expect(report.profit).toBe(0);
});
