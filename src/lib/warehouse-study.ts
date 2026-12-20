/**
 * Warehouse study domain rules (Sam, 2026-12-20).
 * Mother is the stock/identity source; every channel mirrors the same
 * quantity. Composite mothers keep only name + codes; stock lives on
 * component mothers. Packbon shows the final piece count to the worker.
 */
import { amsterdamDayStart, tradingZone } from "./home-bol-orders";
export type MotherKind = "standard" | "composite";
export type MotherStatus = "active" | "paused" | "retired";

export interface MotherLike {
  id: string;
  platformCode?: string | null;
  sku: string;
  name: string;
  kind?: MotherKind | null;
  status?: MotherStatus | null;
  onHand: number;
  reserved?: number;
  safetyBuffer?: number;
  basePriceCents?: number | null;
  purchasePriceCents?: number | null;
  shippingCents?: number | null;
  commissionCents?: number | null;
  marginTargetBps?: number | null;
  reorderPoint?: number | null;
}

export interface ChildLike {
  id: string;
  motherId: string;
  ean: string;
  sellerAccount: string;
  piecesFromMother: number;
  priceCents?: number | null;
  paused?: boolean;
}

export function platformCode(seq: number): string {
  return `SRH-${String(seq).padStart(6, "0")}`;
}

export function childSku(motherSku: string, pieces: number): string {
  return pieces > 1 ? `${motherSku}-X${pieces}` : motherSku;
}

export function motherAvailableQty(m: MotherLike): number {
  if (m.kind === "composite") return 0; // composite has no own stock
  return Math.max(0, m.onHand - (m.reserved ?? 0) - (m.safetyBuffer ?? 0));
}

/** Child quantity mirrors mother; pack divides by pieces taken. */
export function childQuantity(m: MotherLike, pieces: number): number {
  if (pieces <= 0) throw new Error("pieces must be positive");
  return Math.floor(motherAvailableQty(m) / pieces);
}

/** Composite availability = complete packs allowed by weakest component. */
export function compositeQuantity(lines: { mother: MotherLike; qtyPerUnit: number }[]): number {
  if (!lines.length) return 0;
  return Math.min(...lines.map((l) => Math.floor(motherAvailableQty(l.mother) / l.qtyPerUnit)));
}

export interface MarginResult {
  state: "ok" | "red" | "review";
  marginCents: number | null;
  marginBps: number | null;
  errors: string[];
}

/**
 * Red when margin target missed (never stops selling). Review when
 * purchase price missing; expenses still counted. Only zero stock stops.
 */
export function marginState(m: MotherLike, sellPriceCents?: number | null): MarginResult {
  const errors: string[] = [];
  const price = sellPriceCents ?? m.basePriceCents ?? null;
  if (price == null) errors.push("لا سعر بيع/أساسي");
  if (m.purchasePriceCents == null) errors.push("لا سعر شراء — اربطه بتاجر");
  if (m.shippingCents == null) errors.push("لا تكلفة شحن");
  if (m.commissionCents == null) errors.push("لا عمولة");
  if (price == null) return { state: "review", marginCents: null, marginBps: null, errors };
  const costs = (m.purchasePriceCents ?? 0) + (m.shippingCents ?? 0) + (m.commissionCents ?? 0);
  const marginCents = price - costs;
  const marginBps = price > 0 ? Math.round((marginCents / price) * 10000) : null;
  if (m.purchasePriceCents == null) return { state: "review", marginCents, marginBps, errors };
  const target = m.marginTargetBps ?? 2000;
  return {
    state: marginBps != null && marginBps < target ? "red" : "ok",
    marginCents,
    marginBps,
    errors,
  };
}

export function motherProfitCents(input: {
  salesCents: number;
  purchaseCents: number;
  shippingCents: number;
  commissionCents: number;
  expensesCents?: number;
  returnsCents?: number;
}): number {
  return (
    input.salesCents -
    input.purchaseCents -
    input.shippingCents -
    input.commissionCents -
    (input.expensesCents ?? 0) -
    (input.returnsCents ?? 0)
  );
}

export function needsReorder(m: MotherLike): boolean {
  return m.kind !== "composite" && motherAvailableQty(m) <= (m.reorderPoint ?? 0);
}

export function daysOfStock(available: number, soldLast30Days: number): number | null {
  if (soldLast30Days <= 0) return null;
  return Math.floor(available / (soldLast30Days / 30));
}

/** Transfer child mother→mother. Last child retires old mother record. */
export function transferPlan(childrenOfOldMother: ChildLike[], movingChildId: string) {
  const remaining = childrenOfOldMother.filter((c) => c.id !== movingChildId);
  return {
    needsConfirmation: childrenOfOldMother.length > 1,
    retireOldMother: remaining.length === 0,
    remainingChildren: remaining.length,
  };
}

/** Detached child becomes its own mother with a NEW sku (sku is unique). */
export function detachedSku(oldSku: string, platformSeq: number): string {
  return `${oldSku}-${platformSeq}`;
}

/** Packbon final result for warehouse worker: order qty × offer pieces. */
export function packbonFinalPieces(orderQty: number, piecesPerOfferAtSale: number): number {
  if (orderQty <= 0 || piecesPerOfferAtSale <= 0) throw new Error("quantities positive");
  return orderQty * piecesPerOfferAtSale;
}

export type OrderStage =
  | "new"
  | "preparing"
  | "confirmed"
  | "awaiting_shipment"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "returned";

export const ORDER_STAGES: { key: OrderStage; label: string }[] = [
  { key: "new", label: "طلبات جديدة" },
  { key: "preparing", label: "قيد التجهيز" },
  { key: "confirmed", label: "تم تأكيد الطلب" },
  { key: "awaiting_shipment", label: "انتظار الشحن" },
  { key: "shipped", label: "تم الشحن" },
  { key: "delivered", label: "تم التسليم" },
  { key: "cancelled", label: "ملغي" },
  { key: "returned", label: "مرتجع" },
];

export function isLate(shipBy: string | null | undefined, stage: OrderStage, now = new Date()) {
  if (!shipBy || ["shipped", "delivered", "cancelled", "returned"].includes(stage)) return false;
  return new Date(shipBy).getTime() < now.getTime();
}

export type SalesPeriod = "today" | "week" | "month30" | "year" | "days360";
export function periodStart(period: SalesPeriod, now = new Date()): Date {
  if (period === "year") {
    const year = new Intl.DateTimeFormat("en", { timeZone: tradingZone, year: "numeric" }).format(
      now,
    );
    return amsterdamDayStart(new Date(year + "-01-01T12:00:00Z"));
  }
  return amsterdamDayStart(now, { today: 0, week: -6, month30: -29, days360: -359 }[period]);
}

/** Aggregate sales by mother: 100 duplicate EANs = one mother quantity. */
export function aggregateByMother<
  T extends { motherId: string; quantity: number; amountCents?: number },
>(rows: T[]) {
  const map = new Map<string, { motherId: string; quantity: number; amountCents: number }>();
  for (const r of rows) {
    const cur = map.get(r.motherId) ?? { motherId: r.motherId, quantity: 0, amountCents: 0 };
    cur.quantity += r.quantity;
    cur.amountCents += r.amountCents ?? 0;
    map.set(r.motherId, cur);
  }
  return [...map.values()].sort((a, b) => b.quantity - a.quantity);
}

export function csvEscape(v: unknown): string {
  const raw = String(v ?? "");
  // Product titles, names and references come from users and providers.
  // Quoting a CSV cell alone does not prevent spreadsheet formula evaluation.
  const formula = /^[\s\u200b]*[=+\-@＝＋－＠]/u.test(raw) && !/^-\d+(?:[.,]\d+)?$/.test(raw);
  const s = typeof v === "string" && formula ? "'" + raw : raw;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
}
