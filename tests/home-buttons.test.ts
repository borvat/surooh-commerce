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
  test("every click lands on the page its label promises (Sam 2026-12-20)", () => {
    // Orders KPI/sidebar/shortcut/date -> real bol orders page, not pakbon flow
    expect(home).toContain('href="/orders"');
    expect(home).toContain('{ to: "/orders", label: "الطلبات"');
    expect(home).toContain('go("/orders")');
    // Traders, not customers; warehouse, not a second products
    expect(home).not.toContain("العملاء");
    expect(home).toContain('label: "التجار"');
    expect(home).toContain('{ to: "/warehouse", label: "المخزون"');
    // Best sellers -> its report section; add order -> manual order form
    expect(home).toContain("/order-flow?section=best");
    expect(home).toContain("/order-flow?section=new");
    // Alerts: each group its own filter, all-alerts really all
    expect(home).toContain("/mothers?filter=review");
    expect(home).toContain("/mothers?filter=zero");
    expect(home).toContain("/mothers?filter=reorder");
    expect(home).toContain("/mothers?filter=alerts");
    expect(home).not.toContain('href="/warehouse"');
    expect(dash).toContain("orderHref");
  });
});
