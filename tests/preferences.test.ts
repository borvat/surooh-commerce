import { expect, test } from "bun:test";
import { labels, secondaryValue, reportDate } from "../src/lib/report-language";

test("Only an explicit dated conversion can supplement the original EUR value", () => {
  const valid = { currency: "GBP", reporting_rate: 0.87, rate_date: "2026-03-20", language: "en" };
  expect(secondaryValue(10000, valid)).toContain("87.00");
  expect(secondaryValue(10000, valid)).toContain("GBP");
  expect(secondaryValue(0, valid)).toContain("0.00");
  for (const args of [
    { currency: "EUR" },
    { currency: "XXX" },
    { rate_date: null },
    { reporting_rate: 0 },
    { reporting_rate: -1 },
  ]) {
    expect(secondaryValue(10000, { ...valid, ...args })).toBeNull();
  }
  expect(secondaryValue(null, valid)).toBeNull();
  expect(secondaryValue(10000)).toBeNull();
});
test("Document dates and titles use the stored language and Dutch business day", () => {
  expect(labels("nl").invoice).toEqual("Factuur");
  expect(labels("en").credit).toEqual("Credit note");
  expect(labels(null).invoice).toEqual("فاتورة");
  expect(reportDate("2026-08-31T22:20:00Z", "nl")).toMatch(/^1 sep/);
});
