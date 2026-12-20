/**
 * Pure helpers for bol order items (Retailer API v10).
 * The orders LIST payload carries no unitPrice/title on its items; the
 * order DETAIL payload (GET /retailer/orders/{id}) does. Amounts and
 * best-sellers must therefore come from detail items.
 */
export type BolOrderItem = {
  orderItemId?: string | number;
  quantity?: number;
  quantityShipped?: number;
  ean?: string;
  fulfilmentMethod?: string;
  fulfilment?: { method?: string; latestDeliveryDate?: string; expiryDate?: string };
  quantityCancelled?: number;
  unitPrice?: number;
  totalPrice?: number;
  commission?: number;
  latestChangedDateTime?: string;
  cancellationRequest?: boolean;
  latestDeliveryDate?: string;
  expiryDate?: string;
  product?: { ean?: string; title?: string };
  offer?: { reference?: string; offerId?: string };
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
  if (
    cancelled > 0 &&
    typeof i.totalPrice === "number" &&
    Number.isFinite(i.totalPrice) &&
    (i.quantity ?? 0) > 0
  )
    return Math.round((i.totalPrice * 100 * qty) / i.quantity!);
  if (typeof i.totalPrice === "number" && Number.isFinite(i.totalPrice))
    return Math.round(i.totalPrice * 100);
  if (typeof i.unitPrice === "number" && Number.isFinite(i.unitPrice))
    return Math.round(i.unitPrice * 100) * qty;
  return 0;
}

/** A total needs a price for every non-cancelled line. */
export function bolOrderAmountCents(items: BolOrderItem[] | undefined): number | null {
  if (!items?.length) return null;
  if (
    items.some(
      (i) => effectiveQty(i) > 0 && !Number.isFinite(i.totalPrice) && !Number.isFinite(i.unitPrice),
    )
  )
    return null;
  return items.reduce((s, i) => s + bolLineAmountCents(i), 0);
}

export const bolItemKey = (i: BolOrderItem): string =>
  i.product?.ean ?? i.ean ?? i.offer?.reference ?? i.product?.title ?? "";

export function unshipped(i: BolOrderItem) {
  return Math.max(0, effectiveQty(i) - Math.max(0, Math.trunc(i.quantityShipped ?? 0)));
}
export const isFbb = (i: BolOrderItem) =>
  ["FBB", "LVB"].includes((i.fulfilment?.method ?? i.fulfilmentMethod ?? "").toUpperCase());

export type ListedOrder = {
  orderId: string;
  orderPlacedDateTime?: string;
  dateTimeOrderPlaced?: string;
  orderItems?: BolOrderItem[];
};
export type OrderListStatus = "OPEN" | "SHIPPED" | "ALL";

// A filtered bol list may include only a subset of the lines in this order.
// EAN isn't a line identifier; never fold two identified lines into one.
export function mergeOrderItems(old: BolOrderItem[], fresh: BolOrderItem[], keepUnseen = true) {
  const result = [...old];
  const consumed = new Set<number>();
  for (const item of fresh) {
    const matches = old.flatMap((o, idx) => {
      if (consumed.has(idx)) return [];
      if (item.orderItemId != null && o.orderItemId != null)
        return String(item.orderItemId) === String(o.orderItemId) ? [idx] : [];
      const same = bolItemKey(o) === bolItemKey(item) && !!bolItemKey(o);
      return same &&
        (!o.offer?.offerId || !item.offer?.offerId || o.offer.offerId === item.offer.offerId)
        ? [idx]
        : [];
    });
    const idx = matches.length === 1 ? matches[0]! : -1;
    const base = old[idx];
    if (!base) {
      result.push(item);
      continue;
    }
    consumed.add(idx);
    const joined = {
      ...base,
      ...item,
      product: { ...base.product, ...item.product },
      offer: { ...base.offer, ...item.offer },
      fulfilment: { ...base.fulfilment, ...item.fulfilment },
    };
    if (item.fulfilmentMethod && !item.fulfilment?.method)
      joined.fulfilment.method = item.fulfilmentMethod;
    // Thin lists may explicitly omit nullable detail fields on refresh.
    // Keep details only for the same identified line.
    for (const field of ["unitPrice", "totalPrice", "commission"] as const) {
      if (item[field] == null && base[field] != null) joined[field] = base[field];
    }
    if (!item.product?.title && base.product?.title) joined.product.title = base.product.title;
    if (
      ((item.quantity != null && base.quantity !== item.quantity) ||
        (item.unitPrice != null && base.unitPrice !== item.unitPrice)) &&
      item.totalPrice == null
    )
      delete joined.totalPrice;
    result[idx] = joined;
  }
  return result.filter((_, idx) => keepUnseen || idx >= old.length || consumed.has(idx));
}

export function groupOrderPages(lists: { order: ListedOrder; status: OrderListStatus }[]) {
  const orders = new Map<string, ListedOrder>();
  for (const { order, status } of lists) {
    const id = String(order.orderId),
      old = orders.get(id);
    const items = (order.orderItems ?? []).map((i) => {
      const item = { ...i };
      if (i.ean && !i.product?.ean) item.product = { ...i.product, ean: i.ean };
      if (status === "SHIPPED" && i.quantityShipped == null) item.quantityShipped = effectiveQty(i);
      if (status === "OPEN" && i.quantityShipped == null) item.quantityShipped = 0;
      return item;
    });
    orders.set(id, {
      ...old,
      ...order,
      orderId: id,
      orderItems: mergeOrderItems(old?.orderItems ?? [], items),
    });
  }
  return [...orders.values()].sort(
    (a, b) =>
      (b.orderPlacedDateTime ?? "").localeCompare(a.orderPlacedDateTime ?? "") ||
      a.orderId.localeCompare(b.orderId),
  );
}

export function orderState(items: BolOrderItem[]) {
  if (!items.length || items.some(unshipped)) return "OPEN";
  return items.some(effectiveQty) ? "SHIPPED" : "CANCELLED";
}

// The existing review ledger is keyed by order + EAN. Aggregate after
// excluding fulfilled lines, never combine those lines in the order itself.
export function openRetailerLines(items: BolOrderItem[]) {
  const sums = new Map<string, number>();
  for (const i of items) {
    const ean = i.product?.ean ?? i.ean;
    const qty = unshipped(i);
    if (!ean || !qty || isFbb(i)) continue;
    sums.set(ean, (sums.get(ean) ?? 0) + qty);
  }
  return [...sums].map(([ean, quantity]) => ({ ean, quantity }));
}

// v10 OrderOrderItem.commission covers all units of one order item.
// Never multiply the official line charge by the number of units. A stale
// pre-cancellation detail does not prove a revised charge.
export function lineCommissionCents(item: BolOrderItem, unit: number | null | undefined) {
  const n = effectiveQty(item);
  if (!n) return 0;
  if (item.commission != null && Number.isFinite(item.commission) && !item.quantityCancelled)
    return Math.round(item.commission * 100);
  return unit == null ? null : unit * n;
}

// Preserve only the customer label needed by the authenticated order search.
// Detail responses can contain shipping and billing addresses and contact data.
export function retailCustomerName(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
  for (const key of ["shipmentDetails", "billingDetails"]) {
    const detail = raw[key];
    if (!detail || typeof detail !== "object") continue;
    const person = detail as Record<string, unknown>;
    const label =
      [text(person["firstName"]), text(person["surname"])].filter(Boolean).join(" ") ||
      text(person["company"]);
    if (label) return label.slice(0, 180);
  }
  return text(raw["customerName"]).slice(0, 180) || null;
}
export function orderObservation(
  prior: Record<string, unknown> | undefined,
  row: ListedOrder,
  detail: ListedOrder | undefined,
  items: BolOrderItem[],
) {
  const at =
    detail?.orderPlacedDateTime ??
    detail?.dateTimeOrderPlaced ??
    row.orderPlacedDateTime ??
    row.dateTimeOrderPlaced ??
    prior?.["orderPlacedDateTime"] ??
    prior?.["dateTimeOrderPlaced"];
  return {
    orderId: String(row.orderId),
    orderPlacedDateTime: typeof at === "string" ? at : null,
    customerName:
      retailCustomerName(detail) ?? retailCustomerName(row) ?? retailCustomerName(prior),
    orderItems: items,
  };
}
