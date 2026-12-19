/**
 * Platform completion modules (bol only live channel, channel-neutral
 * architecture, all external connections simulated/dry-run):
 * distribution/LVB transfers, purchasing forecast + supplier scorecard,
 * VAT/OSS invoices + accounting export shapes, margin reporting +
 * loss alerts, pick waves + carrier rules, transactional email +
 * service inbox, admin/roles/audit, integrations registry, API +
 * webhooks (simulated), stock health, dead stock, audit replay,
 * backup/export. Fair scarcity is the adopted default (2026-12-19).
 */
import type { ChildOffer, MotherStockEngine } from "./mother-stock";

// ---------- Distribution / LVB transfers ----------
export interface Transfer {
  id: string;
  motherSku: string;
  from: string; // warehouse | LVB:<account> | FULFILMENT
  to: string;
  pieces: number;
  state: "planned" | "in_transit" | "received" | "cancelled";
  etaDays: number;
}
export class Distribution {
  readonly transfers: Transfer[] = [];
  private seq = 0;
  plan(motherSku: string, from: string, to: string, pieces: number, etaDays: number): Transfer {
    if (pieces <= 0) throw new Error("pieces must be positive");
    const t: Transfer = {
      id: `TRF-${++this.seq}`,
      motherSku,
      from,
      to,
      pieces,
      state: "planned",
      etaDays,
    };
    this.transfers.push(t);
    return t;
  }
  dispatch(id: string): Transfer {
    const t = this.get(id);
    if (t.state !== "planned") throw new Error(`transfer ${id} is ${t.state}`);
    t.state = "in_transit";
    return t;
  }
  receive(id: string): Transfer {
    const t = this.get(id);
    if (t.state !== "in_transit") throw new Error(`transfer ${id} is ${t.state}`);
    t.state = "received";
    return t;
  }
  inTransitPieces(motherSku: string): number {
    return this.transfers
      .filter((t) => t.motherSku === motherSku && t.state === "in_transit")
      .reduce((n, t) => n + t.pieces, 0);
  }
  private get(id: string): Transfer {
    const t = this.transfers.find((x) => x.id === id);
    if (!t) throw new Error(`unknown transfer ${id}`);
    return t;
  }
}
/** Suggest LVB replenishment: target days of cover at sales velocity. */
export function distributionSuggestion(input: {
  lvbStock: number;
  dailySales: number;
  targetCoverDays: number;
  warehouseAvailable: number;
  inTransit: number;
}): { suggestedPieces: number; coverDays: number; reason: string } {
  const coverDays = input.dailySales > 0 ? Math.floor(input.lvbStock / input.dailySales) : 999;
  const need = Math.max(
    0,
    Math.ceil(input.dailySales * input.targetCoverDays) - input.lvbStock - input.inTransit,
  );
  const suggestedPieces = Math.min(need, Math.max(0, input.warehouseAvailable));
  return {
    suggestedPieces,
    coverDays,
    reason:
      suggestedPieces > 0
        ? `LVB cover ${coverDays}d < target ${input.targetCoverDays}d`
        : "LVB cover sufficient or warehouse empty",
  };
}

// ---------- Purchasing forecast + supplier scorecard ----------
export function reorderForecast(input: {
  available: number;
  inTransit: number;
  dailySales: number;
  leadTimeDays: number;
  safetyDays: number;
  moq: number;
}): { reorderPoint: number; orderQty: number; daysUntilStockout: number; urgent: boolean } {
  const reorderPoint = Math.ceil(input.dailySales * (input.leadTimeDays + input.safetyDays));
  const daysUntilStockout =
    input.dailySales > 0 ? Math.floor((input.available + input.inTransit) / input.dailySales) : 999;
  const rawNeed = reorderPoint - input.available - input.inTransit;
  const orderQty =
    rawNeed <= 0 ? 0 : Math.max(input.moq, Math.ceil(rawNeed / input.moq) * input.moq);
  return {
    reorderPoint,
    orderQty,
    daysUntilStockout,
    urgent: daysUntilStockout <= input.leadTimeDays,
  };
}
export interface SupplierScore {
  supplier: string;
  orders: number;
  onTimePct: number;
  defectPct: number;
  priceScore: number; // 0-100, higher cheaper
  total: number;
}
export function supplierScorecard(
  rows: {
    supplier: string;
    orders: number;
    onTime: number;
    defects: number;
    units: number;
    priceScore: number;
  }[],
): SupplierScore[] {
  return rows
    .map((r) => {
      const onTimePct = r.orders ? Math.round((r.onTime / r.orders) * 100) : 0;
      const defectPct = r.units ? Math.round((r.defects / r.units) * 1000) / 10 : 0;
      const total = Math.round(onTimePct * 0.4 + (100 - defectPct * 10) * 0.3 + r.priceScore * 0.3);
      return {
        supplier: r.supplier,
        orders: r.orders,
        onTimePct,
        defectPct,
        priceScore: r.priceScore,
        total,
      };
    })
    .sort((a, b) => b.total - a.total);
}

// ---------- VAT/OSS invoices + accounting export ----------
export interface InvoiceLine {
  description: string;
  qty: number;
  unitPriceInclVatCents: number;
  vatRatePct: number;
}
export interface Invoice {
  number: string;
  account: string;
  country: string;
  oss: boolean;
  lines: (InvoiceLine & { netCents: number; vatCents: number; grossCents: number })[];
  netCents: number;
  vatCents: number;
  grossCents: number;
}
const OSS_COUNTRIES: Record<string, number> = { NL: 21, BE: 21, DE: 19, FR: 20 };
export function buildInvoice(
  number: string,
  account: string,
  country: string,
  lines: InvoiceLine[],
): Invoice {
  const rate = OSS_COUNTRIES[country];
  if (rate == null) throw new Error(`VAT rate for ${country} غير مثبت — configure first`);
  const built = lines.map((l) => {
    const grossCents = l.qty * l.unitPriceInclVatCents;
    const netCents = Math.round(grossCents / (1 + rate / 100));
    return { ...l, vatRatePct: rate, netCents, vatCents: grossCents - netCents, grossCents };
  });
  return {
    number,
    account,
    country,
    oss: country !== "NL",
    lines: built,
    netCents: built.reduce((n, l) => n + l.netCents, 0),
    vatCents: built.reduce((n, l) => n + l.vatCents, 0),
    grossCents: built.reduce((n, l) => n + l.grossCents, 0),
  };
}
/** Accounting export shapes (files only, no live connection). */
export function accountingExport(
  invoices: Invoice[],
  target: "exact" | "eboekhouden" | "moneybird",
): string {
  if (target === "exact")
    return [
      "Journal;Account;Date;AmountDC;VATCode;Description",
      ...invoices.map(
        (i) =>
          `70;8000;;${(i.netCents / 100).toFixed(2)};${i.country}${i.lines[0]?.vatRatePct};${i.number} ${i.account}`,
      ),
    ].join("\n");
  if (target === "eboekhouden")
    return [
      "Factuurnummer;Relatie;BedragExcl;BTW;Land",
      ...invoices.map(
        (i) =>
          `${i.number};${i.account};${(i.netCents / 100).toFixed(2)};${(i.vatCents / 100).toFixed(2)};${i.country}`,
      ),
    ].join("\n");
  return JSON.stringify(
    invoices.map((i) => ({
      reference: i.number,
      contact: i.account,
      total_excl: i.netCents / 100,
      vat: i.vatCents / 100,
      country: i.country,
      oss: i.oss,
    })),
    null,
    2,
  );
}

// ---------- Margin reporting + loss alerts ----------
export interface MarginRow {
  key: string;
  revenueCents: number;
  costCents: number | null;
  commissionCents: number | null;
  shippingCents: number | null;
  returnsCents: number | null;
  profitCents: number | null; // null = غير مثبت inputs
}
export function marginRow(
  key: string,
  input: {
    units: number;
    priceCents: number;
    unitCostCents: number | null;
    commissionPct: number | null;
    shippingCents: number | null;
    returnsCents: number | null;
  },
): MarginRow {
  const revenueCents = input.units * input.priceCents;
  if (
    input.unitCostCents == null ||
    input.commissionPct == null ||
    input.shippingCents == null ||
    input.returnsCents == null
  )
    return {
      key,
      revenueCents,
      costCents: null,
      commissionCents: null,
      shippingCents: null,
      returnsCents: null,
      profitCents: null,
    };
  const costCents = input.units * input.unitCostCents;
  const commissionCents = Math.round((revenueCents * input.commissionPct) / 100);
  const shippingCents = input.units * input.shippingCents;
  const returnsCents = input.units * input.returnsCents;
  return {
    key,
    revenueCents,
    costCents,
    commissionCents,
    shippingCents,
    returnsCents,
    profitCents: revenueCents - costCents - commissionCents - shippingCents - returnsCents,
  };
}
export function lossAlerts(
  engine: MotherStockEngine,
): { ean: string; account: string; lossPerSaleCents: number; message: string }[] {
  return engine.losingChildren().map((l) => ({
    ean: l.offer.ean,
    account: l.offer.sellerAccount,
    lossPerSaleCents: l.lossPerSaleCents,
    message: `Verlieskind ${l.offer.ean} (${l.offer.sellerAccount}): -€${(l.lossPerSaleCents / 100).toFixed(2)}/verkoop, minimum €${((l.suggestedMinPriceCents ?? 0) / 100).toFixed(2)}`,
  }));
}

// ---------- Pick waves + carrier rules ----------
export interface PickOrder {
  orderId: string;
  account: string;
  country: string;
  weightGrams: number;
  lines: number;
}
export function carrierRule(
  country: string,
  weightGrams: number,
): { carrier: string; service: string; simulated: true } {
  if (country === "NL")
    return { carrier: weightGrams <= 2000 ? "PostNL" : "DHL", service: "parcel", simulated: true };
  if (country === "BE") return { carrier: "bpost", service: "bpack", simulated: true };
  if (country === "DE") return { carrier: "DHL", service: "paket", simulated: true };
  return { carrier: "DPD", service: "classic", simulated: true };
}
export function pickWaves(
  orders: PickOrder[],
  maxOrdersPerWave: number,
): { wave: number; carrier: string; orderIds: string[] }[] {
  const byCarrier = new Map<string, string[]>();
  for (const o of orders) {
    const c = carrierRule(o.country, o.weightGrams).carrier;
    byCarrier.set(c, [...(byCarrier.get(c) ?? []), o.orderId]);
  }
  const waves: { wave: number; carrier: string; orderIds: string[] }[] = [];
  let n = 0;
  for (const [carrier, ids] of [...byCarrier.entries()].sort())
    for (let i = 0; i < ids.length; i += maxOrdersPerWave)
      waves.push({ wave: ++n, carrier, orderIds: ids.slice(i, i + maxOrdersPerWave) });
  return waves;
}

// ---------- Email templates + service inbox ----------
export const EMAIL_TEMPLATES = {
  order_confirmation: {
    subject: "Uw bestelling {{orderId}} is ontvangen",
    body: "Beste klant, uw bestelling {{orderId}} via {{account}} is ontvangen.",
  },
  shipped: {
    subject: "Uw bestelling {{orderId}} is verzonden",
    body: "Track & trace: {{tracking}} ({{carrier}}).",
  },
  return_label: {
    subject: "Retourlabel voor {{orderId}}",
    body: "Uw retourlabel: {{tracking}}. Lever het pakket in binnen 14 dagen.",
  },
  refund: {
    subject: "Terugbetaling voor {{orderId}}",
    body: "Uw terugbetaling van {{amount}} is verwerkt.",
  },
} as const;
export function renderTemplate(
  name: keyof typeof EMAIL_TEMPLATES,
  vars: Record<string, string>,
): { subject: string; body: string } {
  const t = EMAIL_TEMPLATES[name];
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? `{{${k}}}`);
  return { subject: fill(t.subject), body: fill(t.body) };
}
export interface ServiceTicket {
  id: string;
  account: string;
  orderId: string;
  subject: string;
  state: "open" | "answered" | "closed";
  slaHours: number;
}
export class ServiceInbox {
  readonly tickets: ServiceTicket[] = [];
  private seq = 0;
  open(account: string, orderId: string, subject: string): ServiceTicket {
    const t: ServiceTicket = {
      id: `TKT-${++this.seq}`,
      account,
      orderId,
      subject,
      state: "open",
      slaHours: 24,
    };
    this.tickets.push(t);
    return t;
  }
  answer(id: string): ServiceTicket {
    const t = this.get(id);
    t.state = "answered";
    return t;
  }
  close(id: string): ServiceTicket {
    const t = this.get(id);
    t.state = "closed";
    return t;
  }
  private get(id: string): ServiceTicket {
    const t = this.tickets.find((x) => x.id === id);
    if (!t) throw new Error(`unknown ticket ${id}`);
    return t;
  }
}

// ---------- Admin/roles/audit, integrations, API/webhooks ----------
export type PlatformRole = "owner" | "ops" | "warehouse" | "purchasing" | "accounting" | "readonly";
const ROLE_PERMISSIONS: Record<PlatformRole, string[]> = {
  owner: ["*"],
  ops: ["orders", "stock", "returns", "service", "repricer_dry_run"],
  warehouse: ["pick", "pack", "receive", "returns_inspect"],
  purchasing: ["forecast", "purchase_orders", "suppliers"],
  accounting: ["invoices", "margin", "export"],
  readonly: ["view"],
};
export function can(role: PlatformRole, permission: string): boolean {
  const p = ROLE_PERMISSIONS[role];
  return p.includes("*") || p.includes(permission) || permission === "view";
}
export interface AuditEntry {
  at: string;
  actor: string;
  role: PlatformRole;
  action: string;
  detail: string;
}
export class AuditLog {
  readonly entries: AuditEntry[] = [];
  record(actor: string, role: PlatformRole, action: string, detail: string): AuditEntry {
    const e = { at: new Date().toISOString(), actor, role, action, detail };
    this.entries.push(e);
    return e;
  }
}
export const INTEGRATIONS = [
  { id: "bol", kind: "marketplace", state: "read_only_connected", liveWrite: false },
  { id: "sendcloud", kind: "shipping", state: "simulated", liveWrite: false },
  { id: "postnl", kind: "carrier", state: "simulated", liveWrite: false },
  { id: "dhl", kind: "carrier", state: "simulated", liveWrite: false },
  { id: "bpost", kind: "carrier", state: "simulated", liveWrite: false },
  { id: "exact", kind: "accounting", state: "export_file", liveWrite: false },
  { id: "eboekhouden", kind: "accounting", state: "export_file", liveWrite: false },
  { id: "moneybird", kind: "accounting", state: "export_file", liveWrite: false },
  { id: "shopify", kind: "webshop", state: "planned", liveWrite: false },
  { id: "amazon", kind: "marketplace", state: "planned", liveWrite: false },
] as const;
export interface WebhookEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  simulated: true;
  delivered: boolean;
}
export class WebhookOutbox {
  readonly events: WebhookEvent[] = [];
  private seq = 0;
  emit(type: string, payload: Record<string, unknown>): WebhookEvent {
    const e: WebhookEvent = {
      id: `WH-${++this.seq}`,
      type,
      payload,
      simulated: true,
      delivered: false,
    };
    this.events.push(e);
    return e;
  }
  dispatchSimulated(): number {
    let n = 0;
    for (const e of this.events)
      if (!e.delivered) {
        e.delivered = true;
        n++;
      }
    return n;
  }
}
/** Simulated public API surface (read models only). */
export function apiMotherStock(engine: MotherStockEngine) {
  return [...engine.mothers.values()].map((m) => ({
    sku: m.sku,
    name: m.name,
    onHand: m.onHand,
    reserved: m.reserved,
    available: engine.available(m.id),
    children: engine.children
      .filter((c) => c.recipe.some((l) => l.motherId === m.id))
      .map((c) => ({
        ean: c.ean,
        account: c.sellerAccount,
        reference: engine.inheritedReference(c),
        availability: engine.offerAvailability(c),
        priceCents: c.priceCents ?? null,
      })),
  }));
}

// ---------- Additional proposals ----------
export function stockHealthScore(input: {
  available: number;
  reserved: number;
  dailySales: number;
  losingChildren: number;
  conflicts: number;
}): { score: number; label: string } {
  let score = 100;
  const cover = input.dailySales > 0 ? input.available / input.dailySales : 999;
  if (cover < 7) score -= 30;
  else if (cover < 14) score -= 15;
  score -= Math.min(30, input.losingChildren * 10);
  score -= Math.min(20, input.conflicts * 10);
  if (input.available === 0) score -= 20;
  score = Math.max(0, score);
  return { score, label: score >= 80 ? "gezond" : score >= 50 ? "aandacht" : "kritiek" };
}
export function deadStock(
  mothers: {
    sku: string;
    onHand: number;
    lastSaleDaysAgo: number;
    basePriceCents: number | null;
  }[],
  thresholdDays = 90,
) {
  return mothers
    .filter((m) => m.onHand > 0 && m.lastSaleDaysAgo >= thresholdDays)
    .map((m) => ({
      ...m,
      tiedCapitalCents: m.basePriceCents == null ? null : m.onHand * m.basePriceCents,
    }))
    .sort((a, b) => (b.tiedCapitalCents ?? 0) - (a.tiedCapitalCents ?? 0));
}
/** Replay mother quantity from ledger: opening + sum(deltaOnHand) must equal onHand. */
export function auditReplay(engine: MotherStockEngine, opening: Map<string, number>) {
  return [...engine.mothers.values()].map((m) => {
    const replayed =
      (opening.get(m.id) ?? 0) +
      engine.ledger.filter((l) => l.motherId === m.id).reduce((n, l) => n + l.deltaOnHand, 0);
    return { sku: m.sku, onHand: m.onHand, replayed, matches: replayed === m.onHand };
  });
}
export function conflictQueue(children: ChildOffer[]) {
  return children
    .filter((c) => c.referenceConflict || c.mappingStatus !== "CONFIRMED")
    .map((c) => ({
      ean: c.ean,
      account: c.sellerAccount,
      reason: c.referenceConflict
        ? "reference conflict — blocked until Sam resolves"
        : `mapping ${c.mappingStatus}`,
    }));
}
export function backupExport(engine: MotherStockEngine): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      mothers: [...engine.mothers.values()],
      children: engine.children,
      ledger: engine.ledger,
      reviewQueue: engine.reviewQueue,
    },
    null,
    2,
  );
}
