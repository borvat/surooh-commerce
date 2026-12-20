// Pure helpers for the /channels bol connect form (no secrets, no network).
export function bolBannerText(writeEnabled: boolean): string {
  return writeEnabled
    ? "كتابة bol مفعّلة للمخزون فقط (BOL_WRITE_ENABLED=true) — السعر والمرجع وحالة البيع مقفلة."
    : "وضع القراءة فقط — BOL_WRITE_ENABLED ليست true، لن يرسل النظام أي تعديل إلى bol.com.";
}
/** Owner-only: org owner/admin manage credentials; first user claims an ownerless org. */
export function canManageBol(existingRoles: string[], userRole: string | null): boolean {
  if (userRole === "owner" || userRole === "admin") return true;
  return !existingRoles.some((r) => r === "owner" || r === "admin");
}
export type TestListing = {
  external_offer_id: string | null;
  external_ean: string | null;
  bol_stock: number | null;
  fulfillment_method: string | null;
};
/** Same-value stock test target: FBR offer with known stock, zero-stock first. */
export function pickSameValueTestOffer<T extends TestListing>(rows: T[]): T | null {
  const ok = rows.filter(
    (r) => r.external_offer_id && r.bol_stock != null && r.fulfillment_method !== "FBB",
  );
  return ok.find((r) => r.bol_stock === 0) ?? ok[0] ?? null;
}

/** Verified credentials mean connected, even if channel status lagged behind. */
export function isBolConnected(
  channelStatus: string | null | undefined,
  credStatus: string | null | undefined,
): boolean {
  return credStatus === "verified" || channelStatus === "connected";
}
