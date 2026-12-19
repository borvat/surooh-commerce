import { describe, expect, test } from "bun:test";
import { parseCsv } from "../src/lib/csv";
describe("parseCsv", () => {
  test("parses comma rows with quoted commas", () => {
    expect(parseCsv('sku,name\nA-1,"Fan, desk"')).toEqual([{ sku: "A-1", name: "Fan, desk" }]);
  });
  test("parses semicolon rows and CRLF", () => {
    expect(parseCsv("sku;qty\r\nB-2;5\r\n")).toEqual([{ sku: "B-2", qty: "5" }]);
  });
  test("empty input yields no rows", () => {
    expect(parseCsv("")).toEqual([]);
  });
});
