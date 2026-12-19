import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const sql = readFileSync(
  "supabase/migrations/20261219070000_fix_db_f01_null_channel_order_uniqueness.sql",
  "utf8",
);
describe("DB-F01 migration", () => {
  test("coalesces NULL channel so duplicates cannot bypass uniqueness", () => {
    expect(sql).toContain("coalesce(channel_id");
    expect(sql).toContain("organization_id");
    expect(sql).toContain("where external_ref is not null");
  });
});
