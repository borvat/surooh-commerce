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
  test("a 15s run and scheduler jitter still leave every next clock minute eligible", () => {
    let next: Date | undefined;
    const base = Date.parse("2026-03-29T00:40:00Z");
    for (let i = 0; i < 60; i++) {
      const started = new Date(base + i * 60000 + (i % 2 === 0 ? 35600 : 5200));
      const channel = {
        status: "connected",
        sync_interval_minutes: 1,
        next_sync_at: next?.toISOString() ?? null,
      };
      expect(isSyncDue(channel, started)).toBe(true);
      next = nextSyncAfterSuccess(channel, started);
      expect(next.getTime()).toBe(base + (i + 1) * 60000);
      expect(
        isSyncDue(
          { ...channel, next_sync_at: next.toISOString() },
          new Date(started.getTime() + 15000),
        ),
      ).toBe(false);
    }
  });
  test("interval clamp + next times + backoff cap", () => {
    expect(clampInterval(1)).toBe(1);
    expect(clampInterval(9999)).toBe(1440);
    expect(nextSyncAfterSuccess({ sync_interval_minutes: 15 }, now).toISOString()).toBe(
      "2026-12-20T04:15:00.000Z",
    );
    expect(nextSyncAfterFailure(1, now).toISOString()).toBe("2026-12-20T04:05:00.000Z");
    expect(nextSyncAfterFailure(10, now).toISOString()).toBe("2026-12-20T06:00:00.000Z");
  });
});

describe("honest sync status label", () => {
  const now = new Date("2026-12-20T07:00:00Z");
  test("running shows how long, expired lock says stuck", async () => {
    const { syncStatusLabel } = await import("../src/lib/auto-sync");
    expect(
      syncStatusLabel({ sync_status: "running", sync_locked_until: "2026-12-20T07:08:00Z" }, now),
    ).toContain("بدأت قبل 2 دقيقة");
    expect(
      syncStatusLabel({ sync_status: "running", sync_locked_until: "2026-12-20T06:59:00Z" }, now),
    ).toContain("معلّقة");
  });
  test("success shows last success, stale is called late", async () => {
    const { syncStatusLabel } = await import("../src/lib/auto-sync");
    expect(
      syncStatusLabel(
        {
          sync_status: "success",
          sync_interval_minutes: 1,
          last_auto_sync_at: "2026-12-20T06:59:00Z",
        },
        now,
      ),
    ).toContain("آخر نجاح قبل دقيقة");
    expect(
      syncStatusLabel(
        {
          sync_status: "success",
          sync_interval_minutes: 1,
          last_auto_sync_at: "2026-12-20T06:00:00Z",
        },
        now,
      ),
    ).toContain("متأخرة");
  });
});
