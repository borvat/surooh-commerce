// Pure presentation helpers: no browser, database or marketplace API.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const m = await import(
  "data:text/javascript;base64," +
    Buffer.from(
      stripTypeScriptTypes(readFileSync("src/lib/sync-control.ts", "utf8"), { mode: "transform" }),
    ).toString("base64")
);
test("quantity formatting never turns unknown into zero", () => {
  assert.equal(m.displayQuantity(null), "—");
  assert.equal(m.displayQuantity(0), "0");
  assert.equal(m.displayQuantity(999), "999");
});
test("pagination handles zero, final and changed page counts", () => {
  assert.deepEqual(m.pageBounds(0, 0, 15), {
    previous: false,
    next: false,
    last: 0,
    totalPages: 1,
  });
  assert.deepEqual(m.pageBounds(1, 31, 15), { previous: true, next: true, last: 2, totalPages: 3 });
  assert.equal(m.pageBounds(2, 31, 15).next, false);
});
test("retry readiness and expired leases calculated at database snapshot time", () => {
  const now = "2026-12-14T09:00:00Z",
    future = "2026-12-14T09:00:01Z";
  assert.equal(m.jobActionText({ state: "retry_wait", available_at: now }, now), "جاهزة للاستئناف");
  assert.equal(m.jobActionText({ state: "retry_wait", available_at: future }, now), "انتظار");
  assert.equal(m.jobActionText({ state: "running", lease_until: now }, now), "مهلة منتهية");
  assert.equal(m.jobActionText({ state: "running", lease_until: future }, now), null);
  assert.equal(m.jobActionText({ state: "awaiting_confirmation" }, now), "تأكيد مطلوب");
  assert.equal(m.jobActionText({ state: "succeeded" }, now), null);
});
