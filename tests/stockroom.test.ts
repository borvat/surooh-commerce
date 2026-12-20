import { test, expect } from "bun:test";
import { scanMatches } from "../src/lib/stockroom";
import type { Mother, Offer } from "../src/lib/commerce";
test("scan a pack into pieces and keep ambiguity visible", () => {
  const m = {
    id: "a",
    organization_id: "org",
    sku: "SKU",
    kind: "standard",
    status: "active",
    platform_code: "ID1",
  } as Mother;
  const p = {
    organization_id: "org",
    mother_id: "a",
    ean: "12345678",
    pieces_from_mother: 6,
  } as Offer;
  expect(scanMatches([m], [p], "SKU")[0]?.pieces).toBe(1);
  expect(scanMatches([m], [p], " 12345678 ")[0]?.pieces).toBe(6);
  expect(scanMatches([m], [p, { ...p, pieces_from_mother: 2 }], "12345678")).toHaveLength(2);
  expect(scanMatches([m], [{ ...p, organization_id: "other" }], "12345678")).toHaveLength(0);
  expect(scanMatches([{ ...m, kind: "composite" }], [p], "SKU")).toHaveLength(0);
});
