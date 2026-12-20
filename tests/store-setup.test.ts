import { test, expect } from "bun:test";
import { storeReadiness, type Store } from "../src/lib/store-setup";
test("store steps retain official gaps, validate identity and require a successful pull", () => {
  const profile: Partial<Store> = {
    store_name: "Test",
    legal_name: "Test BV",
    kvk_number: "12345678",
    vat_number: "NL123456789B01",
    iban: "NL00TEST1234567890",
    bank_name: "Bank",
    contact_email: "sales@example.test",
    contact_phone: "0000",
    returns_address: "R",
    address_line1: "A",
    logo_data: "test",
    postal_code: "3000",
    city: "City",
    country: "NL",
  };
  expect(storeReadiness(profile).step).toBe(0);
  profile.status = "connected";
  expect(storeReadiness(profile).step).toBe(1);
  profile.last_order_sync_at = profile.retailer_synced_at = "2026-03-20";
  expect(storeReadiness(profile).percent).toBe(100);
  expect(storeReadiness(profile).step).toBe(3);
  expect(storeReadiness({ ...profile, vat_number: "000" }).missing[0]?.source).toBe(true);
  expect(storeReadiness({ ...profile, iban: "00" }).missing[0]?.source).toBe(false);
  expect(storeReadiness({ ...profile, onboarding_state: "review" }).step).toBe(4);
  expect(storeReadiness({ ...profile, onboarding_state: "active" }).step).toBe(5);
  expect(storeReadiness({ ...profile, onboarding_state: "active", contact_email: null }).step).toBe(
    2,
  );
});
