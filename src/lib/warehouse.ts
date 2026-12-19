// BORVAT Warehouse Phase 1 — pure domain logic (no I/O), unit-tested.
// Dutch operator UI lives in routes; this module decides, it does not fetch.

export type CarrierCode = "postnl" | "dhl" | "dpd" | "bpost" | "other";
export type Role =
  "owner" | "admin" | "ops" | "warehouse" | "purchasing" | "accounting" | "viewer" | "readonly";

export const CARRIERS: { code: CarrierCode; label: string; countries: string[] }[] = [
  { code: "postnl", label: "PostNL", countries: ["NL"] },
  { code: "dhl", label: "DHL", countries: ["NL", "BE", "DE"] },
  { code: "dpd", label: "DPD", countries: ["NL", "BE", "DE"] },
  { code: "bpost", label: "bpost", countries: ["BE"] },
  { code: "other", label: "Anders", countries: [] },
];

export function canOperate(role: Role | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "ops" || role === "warehouse";
}
export function canPurchase(role: Role | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "ops" || role === "purchasing";
}
export function canSeeMargin(role: Role | null | undefined): boolean {
  return canPurchase(role) || role === "accounting";
}

// ---- Order automation rules ----
export interface AutomationRule {
  id: string;
  name: string;
  priority: number;
  active: boolean;
  condition: {
    channel_id?: string;
    country?: string;
    min_lines?: number;
    max_weight_grams?: number;
  };
  action: {
    carrier?: CarrierCode;
    service?: string;
    warehouse_id?: string;
    split?: boolean;
    queue_priority?: number;
  };
}
export interface OrderFacts {
  channel_id: string | null;
  country: string | null;
  line_count: number;
  weight_grams: number | null;
}
export interface AutomationDecision {
  carrier: CarrierCode;
  service: string | null;
  warehouse_id: string | null;
  split: boolean;
  queue_priority: number;
  matched_rule: string | null;
}

export function defaultCarrier(country: string | null): CarrierCode {
  if (country === "BE") return "bpost";
  if (country === "DE") return "dhl";
  return "postnl";
}

/** First matching active rule (lowest priority number) wins; else defaults. */
export function applyAutomationRules(
  rules: AutomationRule[],
  order: OrderFacts,
): AutomationDecision {
  const sorted = [...rules].filter((r) => r.active).sort((a, b) => a.priority - b.priority);
  for (const rule of sorted) {
    const c = rule.condition;
    if (c.channel_id && c.channel_id !== order.channel_id) continue;
    if (c.country && c.country !== order.country) continue;
    if (c.min_lines != null && order.line_count < c.min_lines) continue;
    if (
      c.max_weight_grams != null &&
      (order.weight_grams == null || order.weight_grams > c.max_weight_grams)
    )
      continue;
    return {
      carrier: rule.action.carrier ?? defaultCarrier(order.country),
      service: rule.action.service ?? null,
      warehouse_id: rule.action.warehouse_id ?? null,
      split: rule.action.split ?? false,
      queue_priority: rule.action.queue_priority ?? 100,
      matched_rule: rule.name,
    };
  }
  return {
    carrier: defaultCarrier(order.country),
    service: null,
    warehouse_id: null,
    split: false,
    queue_priority: 100,
    matched_rule: null,
  };
}

// ---- Pick / pack scan verification (keyboard-wedge scanners type + Enter) ----
export interface PickLine {
  component_id: string;
  sku: string;
  barcode: string | null;
  quantity_required: number;
  quantity_picked: number;
  quantity_packed: number;
}
export type ScanResult =
  | { ok: true; line_index: number; complete: boolean }
  | { ok: false; reason: "unknown_code" | "already_complete" | "empty" };

export function scanPick(lines: PickLine[], code: string): ScanResult {
  const trimmed = code.trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  const idx = lines.findIndex(
    (l) => l.sku === trimmed || (l.barcode != null && l.barcode === trimmed),
  );
  if (idx < 0) return { ok: false, reason: "unknown_code" };
  const line = lines[idx]!;
  if (line.quantity_picked >= line.quantity_required)
    return { ok: false, reason: "already_complete" };
  line.quantity_picked += 1;
  return {
    ok: true,
    line_index: idx,
    complete: lines.every((l) => l.quantity_picked >= l.quantity_required),
  };
}

export function scanPack(lines: PickLine[], code: string): ScanResult {
  const trimmed = code.trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  const idx = lines.findIndex(
    (l) => l.sku === trimmed || (l.barcode != null && l.barcode === trimmed),
  );
  if (idx < 0) return { ok: false, reason: "unknown_code" };
  const line = lines[idx]!;
  if (line.quantity_packed >= line.quantity_picked)
    return { ok: false, reason: "already_complete" };
  line.quantity_packed += 1;
  return {
    ok: true,
    line_index: idx,
    complete: lines.every((l) => l.quantity_packed >= l.quantity_required),
  };
}

// ---- Receiving (partial) ----
export interface PoLineState {
  quantity_ordered: number;
  quantity_received: number;
}
export function poStatusAfterReceipt(
  lines: PoLineState[],
): "received" | "partially_received" | "sent" {
  if (lines.every((l) => l.quantity_received >= l.quantity_ordered)) return "received";
  if (lines.some((l) => l.quantity_received > 0)) return "partially_received";
  return "sent";
}
export function validateReceiptQty(line: PoLineState, qty: number): string | null {
  if (!Number.isInteger(qty) || qty <= 0) return "Aantal moet positief zijn";
  if (line.quantity_received + qty > line.quantity_ordered)
    return "Meer ontvangen dan besteld is niet toegestaan";
  return null;
}

// ---- Returns disposition ----
export type ReturnCondition = "new" | "opened" | "used" | "damaged";
export type ReturnDisposition = "restock" | "repair" | "dispose" | "return_to_supplier";
export function suggestedDisposition(condition: ReturnCondition): ReturnDisposition {
  switch (condition) {
    case "new":
      return "restock";
    case "opened":
      return "restock";
    case "used":
      return "repair";
    case "damaged":
      return "dispose";
  }
}

// ---- Reorder suggestions ----
export interface StockLevel {
  component_id: string;
  sku: string;
  available: number;
  safety_stock: number;
}
export function reorderSuggestions(levels: StockLevel[]) {
  return levels
    .filter((l) => l.available < l.safety_stock)
    .map((l) => ({ ...l, suggested_qty: l.safety_stock - l.available }))
    .sort((a, b) => b.suggested_qty - a.suggested_qty);
}

// ---- Margin (honest: missing cost = null, never invented) ----
export interface MarginInput {
  revenue_cents: number;
  quantity: number;
  unit_cost_cents: number | null;
  shipping_cents: number | null;
  channel_fee_cents: number | null;
}
export interface MarginResult {
  margin_cents: number | null;
  margin_pct: number | null;
  missing: string[];
}
export function computeMargin(input: MarginInput): MarginResult {
  const missing: string[] = [];
  if (input.unit_cost_cents == null) missing.push("inkoopprijs");
  if (input.shipping_cents == null) missing.push("verzendkosten");
  if (input.channel_fee_cents == null) missing.push("kanaalkosten");
  if (missing.length > 0) return { margin_cents: null, margin_pct: null, missing };
  const margin =
    input.revenue_cents -
    input.quantity * (input.unit_cost_cents as number) -
    (input.shipping_cents as number) -
    (input.channel_fee_cents as number);
  return {
    margin_cents: margin,
    margin_pct: input.revenue_cents > 0 ? (margin / input.revenue_cents) * 100 : null,
    missing,
  };
}

// ---- Shipping adapter (Sendcloud-shaped; fake until Sam approves a real account) ----
export interface ShipmentRequest {
  order_id: string;
  carrier: CarrierCode;
  service?: string;
  weight_grams?: number;
  idempotency_key: string;
}
export interface ShipmentResult {
  provider: "fake" | "sendcloud";
  provider_ref: string;
  tracking_code: string;
  label_url: string | null;
  status: "label_created";
}
export interface ShippingAdapter {
  createShipment(req: ShipmentRequest): Promise<ShipmentResult>;
}

/** Deterministic fake: same idempotency key => same shipment, no real label. */
export class FakeShippingAdapter implements ShippingAdapter {
  private seen = new Map<string, ShipmentResult>();
  async createShipment(req: ShipmentRequest): Promise<ShipmentResult> {
    const existing = this.seen.get(req.idempotency_key);
    if (existing) return existing;
    const ref = `FAKE-${req.carrier.toUpperCase()}-${req.idempotency_key.slice(0, 12)}`;
    const result: ShipmentResult = {
      provider: "fake",
      provider_ref: ref,
      tracking_code: ref,
      label_url: null,
      status: "label_created",
    };
    this.seen.set(req.idempotency_key, result);
    return result;
  }
}
