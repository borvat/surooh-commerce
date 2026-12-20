import { describe, expect, test } from "bun:test";
import { storeCompleteness, missingStoreFields, storeDisplayName } from "../src/lib/store-profile";
import {
  isSyncDue,
  nextSyncAfterFailure,
  nextSyncAfterSuccess,
  clampInterval,
} from "../src/lib/auto-sync";

describe("store registration completeness", () => {
  test("empty profile is 0% with logo+name missing first", () => {
    const c = storeCompleteness({});
    expect(c.percent).toBe(0);
    expect(c.complete).toBe(false);
    expect(c.missing[0]).toContain("Logo");
    expect(missingStoreFields({})).toContain("اسم المتجر");
  });
  test("full required profile is complete", () => {
    const c = storeCompleteness({
      store_name: "IBBO",
      logo_data: "data:image/png;base64,x",
      legal_name: "QNAN B.V.",
      kvk_number: "123",
      vat_number: "NL123",
      address_line1: "Straat 1",
      postal_code: "7331",
      city: "Apeldoorn",
      country: "NL",
      contact_email: "ceo@x.nl",
    });
    expect(c).toEqual({ percent: 100, missing: [], complete: true });
  });
  test("display name prefers registered store name", () => {
    expect(storeDisplayName({ store_name: "IBBO", retailer_name: "bol name" })).toBe("IBBO");
    expect(storeDisplayName({ retailer_name: "bol name" })).toBe("bol name");
    expect(storeDisplayName({})).toBe("متجر بدون اسم");
  });
});

describe("auto-sync scheduling", () => {
  const now = new Date("2026-12-20T04:00:00Z");
  test("due when connected, enabled, next_sync past/absent", () => {
    expect(isSyncDue({ status: "connected" }, now)).toBe(true);
    expect(isSyncDue({ status: "connected", next_sync_at: "2026-12-20T03:00:00Z" }, now)).toBe(
      true,
    );
    expect(isSyncDue({ status: "connected", next_sync_at: "2026-12-20T05:00:00Z" }, now)).toBe(
      false,
    );
  });
  test("not due when disabled or disconnected or locked running", () => {
    expect(isSyncDue({ status: "connected", auto_sync_enabled: false }, now)).toBe(false);
    expect(isSyncDue({ status: "not_connected" }, now)).toBe(false);
    expect(
      isSyncDue(
        { status: "connected", sync_status: "running", sync_locked_until: "2026-12-20T04:05:00Z" },
        now,
      ),
    ).toBe(false);
    // expired lock self-heals
    expect(
      isSyncDue(
        { status: "connected", sync_status: "running", sync_locked_until: "2026-12-20T03:55:00Z" },
        now,
      ),
    ).toBe(true);
  });
  test("interval clamp + next times + backoff cap", () => {
    expect(clampInterval(1)).toBe(5);
    expect(clampInterval(9999)).toBe(1440);
    expect(nextSyncAfterSuccess({ sync_interval_minutes: 15 }, now).toISOString()).toBe(
      "2026-12-20T04:15:00.000Z",
    );
    expect(nextSyncAfterFailure(1, now).toISOString()).toBe("2026-12-20T04:05:00.000Z");
    expect(nextSyncAfterFailure(10, now).toISOString()).toBe("2026-12-20T06:00:00.000Z");
  });
});
