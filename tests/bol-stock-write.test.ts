import { describe, expect, test } from "bun:test";
import { assertBolWritesEnabled, bolWritesEnabled } from "../src/lib/bol.server";

describe("bol stock-only env kill switch", () => {
  test("an inherited legacy flag cannot authorize either original stock entry point", () => {
    expect(bolWritesEnabled({})).toBe(false);
    expect(bolWritesEnabled({ BOL_WRITE_ENABLED: "false" })).toBe(false);
    expect(bolWritesEnabled({ BOL_WRITE_ENABLED: "true" })).toBe(false);
    const prev = process.env["BOL_WRITE_ENABLED"];
    try {
      delete process.env["BOL_WRITE_ENABLED"];
      expect(() => assertBolWritesEnabled({ stock: 0 })).toThrow("BOL_WRITE_ENABLED");
      process.env["BOL_WRITE_ENABLED"] = "true";
      expect(() => assertBolWritesEnabled({ stock: 0 })).toThrow("للقراءة فقط");
      expect(() => assertBolWritesEnabled({ stock: 12 })).toThrow("للقراءة فقط");
      expect(() => assertBolWritesEnabled()).toThrow("للقراءة فقط");
      expect(() => assertBolWritesEnabled({ price: 9.99 })).toThrow("للمخزون فقط");
      expect(() => assertBolWritesEnabled({ stock: 1, reference: "x" })).toThrow("للمخزون فقط");
      expect(() => assertBolWritesEnabled({})).toThrow("للمخزون فقط");
    } finally {
      if (prev === undefined) delete process.env["BOL_WRITE_ENABLED"];
      else process.env["BOL_WRITE_ENABLED"] = prev;
    }
  });
});
