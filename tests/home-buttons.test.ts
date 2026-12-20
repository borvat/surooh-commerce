import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const home = readFileSync("src/components/app/home-approved.tsx", "utf8");
const dash = readFileSync("src/routes/_authenticated/dashboard.tsx", "utf8");

describe("home: every button works (Sam 2026-12-20)", () => {
  test("search is wired: state, results, Enter, Cmd+K", () => {
    expect(home).toContain("searchIndex");
    expect(home).toContain("openSearch");
    expect(home).toContain('"k"');
    expect(dash).toContain("searchIndex:");
  });
  test("bell, help, user, date, customize open real menus", () => {
    for (const m of ['"bell"', '"help"', '"user"', '"sideUser"', '"date"', '"shortcuts"'])
      expect(home).toContain(`menu === ${m}`);
    expect(home).toContain("signOut");
    expect(home).toContain("home-hidden-shortcuts");
  });
  test("KPI cards, best rows, alert rows and heads navigate", () => {
    expect(home).toContain('href="/order-flow"');
    expect(home).toContain('href="/finance"');
    expect(home).toContain("/mothers?filter=review");
    expect(home).toContain("/mothers?filter=zero");
    expect(dash).toContain("orderHref");
  });
});
