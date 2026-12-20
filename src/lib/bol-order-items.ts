/**
 * Pure helpers for bol order items (Retailer API v10).
 * The orders LIST payload carries no unitPrice/title on its items; the
 * order DETAIL payload (GET /retailer/orders/{id}) does. Amounts and
 * best-sellers must therefore come from detail items.
 */
export type BolOrderItem = {
  quantity?: number;
  quantityCancelled?: number;
  unitPrice?: number;
  totalPrice?: number;
  latestDeliveryDate?: string;
  expiryDate?: string;
  product?: { ean?: string; title?: string };
  offer?: { reference?: string };
};

export const effectiveQty = (i: BolOrderItem): number =>
  Math.max(0, Math.trunc(i.quantity ?? 1) - Math.trunc(i.quantityCancelled ?? 0));

/** Line amount in cents: bol totalPrice when present, else unitPrice × qty.
 * Partially cancelled lines: totalPrice is the pre-cancellation line
 * total, so unitPrice × effective qty wins when both are known —
 * otherwise best-seller value kept counting cancelled pieces. */
export function bolLineAmountCents(i: BolOrderItem): number {
  const qty = effectiveQty(i);
  if (qty === 0) return 0;
  const cancelled = Math.trunc(i.quantityCancelled ?? 0);
  if (cancelled > 0 && typeof i.unitPrice === "number" && Number.isFinite(i.unitPrice))
    return Math.round(i.unitPrice * 100) * qty;
  if (typeof i.totalPrice === "number" && Number.isFinite(i.totalPrice))
    return Math.round(i.totalPrice * 100);
  if (typeof i.unitPrice === "number" && Number.isFinite(i.unitPrice))
    return Math.round(i.unitPrice * 100) * qty;
  return 0;
}

/** Whole-order amount in cents, or null when no item carries a price. */
export function bolOrderAmountCents(items: BolOrderItem[] | undefined): number | null {
  if (!items?.length) return null;
  const priced = items.some(
    (i) => typeof i.totalPrice === "number" || typeof i.unitPrice === "number",
  );
  if (!priced) return null;
  return items.reduce((s, i) => s + bolLineAmountCents(i), 0);
}

export const bolItemKey = (i: BolOrderItem): string =>
  i.product?.ean ?? i.offer?.reference ?? i.product?.title ?? "";
