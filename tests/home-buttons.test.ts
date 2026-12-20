import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { homeLinks } from "../src/lib/commerce";

const shell = readFileSync("src/components/commerce/workspace.tsx", "utf8");
const home = readFileSync("src/components/app/home-approved.tsx", "utf8");

describe("Home navigation contract", () => {
  test("search covers mother's SKUs and all EANs, Enter, Escape, Cmd+K", () => {
    expect(shell).toContain("catalog.keywords");
    for (const key of ["Enter", "Escape", "k"])
      expect(shell).toMatch(new RegExp(`===\\s*["']${key}["']`));
    expect(shell).toContain("input.current?.focus()");
    expect(shell).toContain("/mothers?item=");
    expect(shell).toContain("/mothers?search=");
  });
  test("the single shared sidebar opens menus and can sign out", () => {
    for (const key of ["bell", "help", "profile"])
      expect(shell).toMatch(new RegExp(`menu\\s*===\\s*["']${key}["']`));
    expect(shell).toContain("auth.signOut");
    expect(shell.match(/\bclassName="side"/g)).toHaveLength(1);
    expect(home).not.toContain("<aside");
    expect(home).toContain("home-hidden-shortcuts");
    expect(home).toContain("setCustom(true)");
    expect(home).toContain("setDate(!date)");
  });
  test("open, today, late preserve independent retail filters and source", () => {
    for (const source of ["bol", "manual"]) {
      const href = homeLinks(source);
      for (const name of ["open", "today", "late"] as const) {
        const target = new URL(href[name], "https://example.test");
        expect(target.pathname).toBe("/orders");
        expect(target.searchParams.get("filter")).toBe(name);
        expect(target.searchParams.get("source")).toBe(source);
        expect(home).toContain("links." + name);
      }
      expect(href.finance).toBe(`/finance?period=today&source=${source}`);
      expect(href.best).toBe(`/order-flow?section=best&period=today&source=${source}`);
      expect(href.newOrder).toBe("/order-flow?section=new");
    }
  });
  test("traders, warehouse and alert destinations", () => {
    const href = homeLinks("bol");
    expect(href.trader("same name")).toBe("/traders?mother=same%20name");
    expect(href.mother("product")).toBe("/mothers?item=product");
    for (const filter of ["review", "zero", "reorder", "alerts"] as const)
      expect(href[filter]).toBe("/mothers?filter=" + filter);
    for (const file of [home, shell]) {
      expect(file).toContain("/traders");
      expect(file).toContain("/warehouse");
      expect(file).toContain("/orders");
      expect(file).not.toContain("العملاء");
    }
  });
});
