import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const sql = readFileSync("supabase/migrations/20261220110000_ibbo_mothers_from_bol.sql", "utf8");

describe("IBBO mothers from official bol data", () => {
  test("manual/auto sync service role can execute the bol RPCs", () => {
    expect(sql).toContain("'upsert_bol_offers(uuid,jsonb,boolean)'");
    expect(sql).toContain("'set_channel_retailer(uuid,jsonb)'");
    expect(sql).toContain("grant execute on function public.%s to authenticated, service_role");
    expect(sql).toContain("revoke execute on function public.%s from public, anon");
  });

  test("every official offer creates mother + child together, idempotently", () => {
    expect(sql).toContain("ensure_bol_mother_child(_listing_id)");
    expect(sql).toContain("source_product_id");
    expect(sql).toContain("source_listing_id");
    expect(sql).toContain("mother_child_offer_uniq");
    expect(sql).toContain("insert into public.mother_recipe_lines");
  });

  test("backfills already-pulled offers and never uses demo data", () => {
    expect(sql).toContain("Backfill already-pulled official offers");
    expect(sql).toContain("not coalesce(ch.is_demo, false)");
    expect(sql).toContain("not coalesce(p.is_demo, false)");
    expect(sql).toContain("(l.raw->>'demo') is distinct from 'true'");
  });

  test("mother stock is official FBR max, never summed, FBB excluded", () => {
    expect(sql).toContain("max(coalesce(bol_corrected_stock, bol_stock))");
    expect(sql).toContain("fulfillment_method = 'FBR'");
    expect(sql).not.toContain("sum(coalesce(bol_corrected_stock");
  });
});
