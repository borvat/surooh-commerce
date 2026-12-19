/**
 * Mother stock — one recipe engine, three scenarios:
 * 1. Mother → many EANs: 10 bol EAN offers, one mother pool.
 * 2. One EAN → many components: bundle EAN = 2×A + 1×B.
 * 3. Multi-pack EAN: pack of N = recipe with one component, qty N.
 * Every offer has a recipe: [{motherId, qtyPerUnit}]. Availability =
 * min over components of floor(motherAvailable / qtyPerUnit), capped
 * per EAN. A sale reserves qtyPerUnit × units from every component
 * mother atomically; standalone and bundle/pack EANs share the pool.
 * FBB/LVB offers live in bol's pool and never touch a mother.
 * Nested bundles (bundle inside bundle): phase 2 — recipe lines point
 * at mothers only, so cycles are impossible by construction today.
 */

export interface MotherProduct {
  id: string;
  sku: string;
  name: string;
  onHand: number;
  reserved: number;
  safetyBuffer: number;
}

export interface RecipeLine {
  motherId: string;
  qtyPerUnit: number;
}

export interface ChildOffer {
  id: string;
  ean: string;
  bolOfferId: string;
  sellerAccount: string;
  fulfillment: "FBR" | "FBB";
  mappingStatus: "CONFIRMED" | "PENDING" | "IGNORED";
  /** Single = [{mother,1}], pack of N = [{mother,N}], bundle = many lines. */
  recipe: RecipeLine[];
  stockCap: number | null;
  stockFloor: number | null;
  paused: boolean;
  lastPushedQty: number | null;
}

export type LedgerEvent = "reserve" | "ship" | "release" | "restock" | "correction";

export interface LedgerEntry {
  motherId: string;
  childOfferId: string | null;
  ean: string | null;
  orderRef: string | null;
  event: LedgerEvent;
  /** Pieces of this mother moved (pack size × units for pack EANs). */
  pieces: number;
  deltaOnHand: number;
  deltaReserved: number;
  onHandAfter: number;
  reservedAfter: number;
  reason: string;
}

export interface Reservation {
  idempotencyKey: string;
  childOfferId: string;
  ean: string;
  orderRef: string;
  units: number;
  lines: { motherId: string; pieces: number }[];
  state: "reserved" | "shipped" | "cancelled" | "returned_restocked";
}

export const BOL_STOCK_CAP = 999;

export function motherAvailable(m: MotherProduct): number {
  return Math.max(0, m.onHand - m.reserved - m.safetyBuffer);
}

export class MotherStockEngine {
  readonly ledger: LedgerEntry[] = [];
  private reservations = new Map<string, Reservation>();
  private queue: Promise<unknown> = Promise.resolve();
  readonly mothers: Map<string, MotherProduct>;

  constructor(
    mothers: MotherProduct[],
    readonly children: ChildOffer[],
  ) {
    this.mothers = new Map(mothers.map((m) => [m.id, m]));
    for (const c of children)
      for (const line of c.recipe)
        if (!this.mothers.has(line.motherId)) throw new Error(`unknown mother ${line.motherId}`);
  }

  mother(id: string): MotherProduct {
    const m = this.mothers.get(id);
    if (!m) throw new Error(`unknown mother ${id}`);
    return m;
  }

  available(motherId: string): number {
    return motherAvailable(this.mother(motherId));
  }

  /** Sellable units of one offer right now (pack/bundle aware, capped). */
  offerAvailability(c: ChildOffer): number {
    if (c.paused || c.mappingStatus !== "CONFIRMED" || c.fulfillment === "FBB" || !c.recipe.length)
      return 0;
    const raw = Math.min(
      ...c.recipe.map((l) => Math.floor(this.available(l.motherId) / l.qtyPerUnit)),
    );
    if (c.stockFloor != null && raw <= c.stockFloor) return 0;
    return Math.min(raw, c.stockCap ?? Number.POSITIVE_INFINITY, BOL_STOCK_CAP);
  }

  targets(): Map<string, number> {
    return new Map(this.children.map((c) => [c.ean, this.offerAvailability(c)]));
  }

  private child(ean: string): ChildOffer {
    const c = this.children.find((x) => x.ean === ean);
    if (!c) throw new Error(`unknown EAN ${ean}`);
    return c;
  }

  private log(
    mother: MotherProduct,
    c: ChildOffer | null,
    orderRef: string | null,
    event: LedgerEvent,
    pieces: number,
    dOnHand: number,
    dReserved: number,
    reason: string,
  ) {
    mother.onHand += dOnHand;
    mother.reserved += dReserved;
    if (mother.onHand < 0 || mother.reserved < 0 || mother.reserved > mother.onHand)
      throw new Error(`mother ${mother.sku} stock invariant violated`);
    this.ledger.push({
      motherId: mother.id,
      childOfferId: c?.id ?? null,
      ean: c?.ean ?? null,
      orderRef,
      event,
      pieces,
      deltaOnHand: dOnHand,
      deltaReserved: dReserved,
      onHandAfter: mother.onHand,
      reservedAfter: mother.reserved,
      reason,
    });
  }

  /**
   * Reserve `units` of offer `ean` (single/pack/bundle alike): every
   * recipe component mother is checked first, then all are reserved —
   * all-or-nothing. Serialised single-writer queue (DB: mother row
   * locks in id order) so concurrent last-piece races cannot oversell.
   * Idempotent per orderRef+ean.
   */
  reserve(ean: string, units: number, orderRef: string): Promise<Reservation> {
    const run = () => {
      const key = `${orderRef}:${ean}`;
      const existing = this.reservations.get(key);
      if (existing) return existing;
      const c = this.child(ean);
      if (c.fulfillment === "FBB") throw new Error("FBB/LVB never deducts mother stock");
      if (c.mappingStatus !== "CONFIRMED") throw new Error(`EAN ${ean} mapping not confirmed`);
      if (units <= 0) throw new Error("units must be positive");
      for (const line of c.recipe) {
        const need = line.qtyPerUnit * units;
        if (this.available(line.motherId) < need)
          throw new Error(
            `insufficient mother stock ${this.mother(line.motherId).sku}: need ${need} pieces, available ${this.available(line.motherId)}`,
          );
      }
      const lines = c.recipe.map((line) => ({
        motherId: line.motherId,
        pieces: line.qtyPerUnit * units,
      }));
      for (const line of lines)
        this.log(
          this.mother(line.motherId),
          c,
          orderRef,
          "reserve",
          line.pieces,
          0,
          line.pieces,
          `bol order via EAN ${ean} (${units} unit(s), ${line.pieces} pieces of ${this.mother(line.motherId).sku})`,
        );
      const r: Reservation = {
        idempotencyKey: key,
        childOfferId: c.id,
        ean,
        orderRef,
        units,
        lines,
        state: "reserved",
      };
      this.reservations.set(key, r);
      return r;
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private transition(
    orderRef: string,
    ean: string,
    from: Reservation["state"],
    to: Reservation["state"],
    event: LedgerEvent,
    deltas: (pieces: number) => [number, number],
    reason: string,
  ): Reservation {
    const r = this.reservations.get(`${orderRef}:${ean}`);
    if (!r) throw new Error(`no reservation ${orderRef}:${ean}`);
    if (r.state !== from) throw new Error(`reservation is ${r.state}, expected ${from}`);
    const c = this.child(ean);
    for (const line of r.lines) {
      const [dOn, dRes] = deltas(line.pieces);
      this.log(this.mother(line.motherId), c, orderRef, event, line.pieces, dOn, dRes, reason);
    }
    r.state = to;
    return r;
  }

  ship(orderRef: string, ean: string): Reservation {
    return this.transition(
      orderRef,
      ean,
      "reserved",
      "shipped",
      "ship",
      (p) => [-p, -p],
      "shipped from mother stock",
    );
  }

  cancel(orderRef: string, ean: string): Reservation {
    return this.transition(
      orderRef,
      ean,
      "reserved",
      "cancelled",
      "release",
      (p) => [0, -p],
      "order cancelled, all components released",
    );
  }

  restockReturn(orderRef: string, ean: string): Reservation {
    return this.transition(
      orderRef,
      ean,
      "shipped",
      "returned_restocked",
      "restock",
      (p) => [p, 0],
      "return inspected, all components restocked",
    );
  }

  correct(motherId: string, deltaOnHand: number, reason: string): void {
    const m = this.mother(motherId);
    if (m.onHand + deltaOnHand < m.reserved)
      throw new Error("correction would go below reserved stock");
    this.log(m, null, null, "correction", Math.abs(deltaOnHand), deltaOnHand, 0, reason);
  }
}

export interface PushRow {
  childOfferId: string;
  ean: string;
  bolOfferId: string;
  payload: { amount: number; managedByRetailer: true };
  simulated: true;
}

/** Simulated bol pushes for offers whose target changed. */
export function planPushes(engine: MotherStockEngine): PushRow[] {
  return engine.children
    .filter((c) => c.fulfillment === "FBR" && c.mappingStatus === "CONFIRMED")
    .map((c) => ({ c, target: engine.offerAvailability(c) }))
    .filter(({ c, target }) => target !== (c.lastPushedQty ?? -1))
    .map(({ c, target }) => ({
      childOfferId: c.id,
      ean: c.ean,
      bolOfferId: c.bolOfferId,
      payload: { amount: target, managedByRetailer: true as const },
      simulated: true as const,
    }));
}
