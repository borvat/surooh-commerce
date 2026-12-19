/**
 * Phase 2 — bol only, writes disabled, dry-run/simulated everywhere.
 * 1. bol order import binding onto the mother-stock engine.
 * 2. Repricer per child (floor from mother base price, per-EAN
 *    commission where known, dry-run log only — no live price push).
 * 3. Returns portal basics (simulated label, disposition, refund).
 * 4. Fair scarcity allocation (Sam adopted FAIR, 2026-12-19):
 *    guaranteed reserves first, remainder rotates round-robin so no
 *    account is starved across cycles.
 */
import type { ChildOffer, MotherStockEngine, Reservation } from "./mother-stock";

// ---------- 1. bol order import ----------
export interface BolOrderLinePayload {
  ean?: string;
  /** Mother SKU/reference copied to the child. */
  reference?: string;
  quantity: number;
}
export interface BolOrderPayload {
  account: string;
  orderId: string;
  lines: BolOrderLinePayload[];
}
export interface ImportLineResult {
  ean: string | null;
  status: "reserved" | "duplicate" | "review" | "conflict" | "insufficient";
  reservation?: Reservation;
  reason: string;
}

export class BolOrderImporter {
  private seen = new Map<string, ImportLineResult>();
  readonly importLog: {
    account: string;
    orderId: string;
    at: string;
    results: ImportLineResult[];
  }[] = [];

  constructor(readonly engine: MotherStockEngine) {}

  /**
   * Import one simulated bol order for one account. Each line matches
   * account+EAN+mother reference via the engine; unknown/ambiguous
   * lines go to the review queue and deduct nothing. Re-importing the
   * same account+orderId+line is idempotent (no double deduction).
   */
  async importOrder(order: BolOrderPayload): Promise<ImportLineResult[]> {
    const results: ImportLineResult[] = [];
    for (const [i, line] of order.lines.entries()) {
      const key = `${order.account}:${order.orderId}:${line.ean ?? line.reference ?? i}`;
      const prior = this.seen.get(key);
      if (prior?.status === "reserved") {
        results.push({
          ...prior,
          status: "duplicate",
          reason: "already imported — no double deduction",
        });
        continue;
      }
      const resolved = this.engine.resolveOffer(order.account, {
        ...(line.ean ? { ean: line.ean } : {}),
        ...(line.reference ? { accountReference: line.reference } : {}),
      });
      if (resolved.status !== "resolved" || !resolved.offer) {
        const r: ImportLineResult = {
          ean: line.ean ?? null,
          status: resolved.status === "conflict" ? "conflict" : "review",
          reason: resolved.reason,
        };
        results.push(r);
        continue;
      }
      try {
        const reservation = await this.engine.reserve(
          resolved.offer.ean,
          line.quantity,
          order.orderId,
          order.account,
        );
        const r: ImportLineResult = {
          ean: resolved.offer.ean,
          status: "reserved",
          reservation,
          reason: `mother deducted by recipe (${reservation.lines
            .map((l) => `${l.pieces}×${this.engine.mother(l.motherId).sku}`)
            .join(", ")})`,
        };
        this.seen.set(key, r);
        results.push(r);
      } catch (e) {
        results.push({
          ean: resolved.offer.ean,
          status: "insufficient",
          reason: e instanceof Error ? e.message : String(e),
        });
      }
    }
    this.importLog.push({
      account: order.account,
      orderId: order.orderId,
      at: new Date().toISOString(),
      results,
    });
    return results;
  }

  cancel(orderId: string, ean: string): Reservation {
    return this.engine.cancel(orderId, ean);
  }
  ship(orderId: string, ean: string): Reservation {
    return this.engine.ship(orderId, ean);
  }
}

// ---------- 2. Repricer per child (dry-run) ----------
export interface RepricerInput {
  /** Per-EAN bol commission % incl. fixed fee converted by caller; null = غير مثبت. */
  commissionPct: number | null;
  shippingCents: number | null;
  returnsCents: number | null;
  competitorPriceCents: number | null;
  weHoldKoopblok: boolean;
  ceilingCents: number | null;
  minMarginPct?: number;
}
export interface RepriceDecision {
  ean: string;
  account: string;
  currentCents: number | null;
  floorCents: number | null;
  proposedCents: number | null;
  action: "hold" | "lower_to_win" | "raise" | "blocked_below_floor" | "unknown_inputs";
  reason: string;
  dryRun: true;
}

/**
 * Floor: price must cover mother base × pieces + shipping + returns,
 * grossed up for per-EAN commission and minimum margin:
 *   floor = ceil((baseCost + ship + returns) / (1 - commission% - margin%))
 * Missing commission/shipping/returns are never invented: decision is
 * unknown_inputs («غير مثبت») and price is held. A losing child is
 * never repriced below floor, even to win the koopblok.
 */
export function repriceChild(
  engine: MotherStockEngine,
  child: ChildOffer,
  input: RepricerInput,
): RepriceDecision {
  const base = {
    ean: child.ean,
    account: child.sellerAccount,
    currentCents: child.priceCents ?? null,
    dryRun: true as const,
  };
  const cost = engine.childCostBaseCents(child);
  if (
    cost == null ||
    child.priceCents == null ||
    input.commissionPct == null ||
    input.shippingCents == null ||
    input.returnsCents == null
  )
    return {
      ...base,
      floorCents: null,
      proposedCents: child.priceCents ?? null,
      action: "unknown_inputs",
      reason: "غير مثبت: base price/commission/shipping/returns incomplete — price held",
    };
  const margin = (input.minMarginPct ?? 10) / 100;
  const denom = 1 - input.commissionPct / 100 - margin;
  if (denom <= 0)
    return {
      ...base,
      floorCents: null,
      proposedCents: child.priceCents,
      action: "unknown_inputs",
      reason: "commission + margin >= 100% — check inputs",
    };
  const floor = Math.ceil((cost + input.shippingCents + input.returnsCents) / denom);
  const ceiling = input.ceilingCents ?? Number.POSITIVE_INFINITY;
  const current = child.priceCents;

  if (current < floor)
    return {
      ...base,
      floorCents: floor,
      proposedCents: Math.min(floor, ceiling),
      action: "raise",
      reason: `losing child below floor ${floor} — raise to floor, never below`,
    };
  if (input.competitorPriceCents != null && !input.weHoldKoopblok) {
    const winPrice = input.competitorPriceCents - 1;
    if (winPrice < floor)
      return {
        ...base,
        floorCents: floor,
        proposedCents: current,
        action: "blocked_below_floor",
        reason: `competitor ${input.competitorPriceCents} would need ${winPrice} < floor ${floor} — koopblok not bought at a loss`,
      };
    if (winPrice < current)
      return {
        ...base,
        floorCents: floor,
        proposedCents: Math.max(winPrice, floor),
        action: "lower_to_win",
        reason: `undercut competitor by 1 cent, above floor ${floor}`,
      };
  }
  if (input.weHoldKoopblok && input.competitorPriceCents != null) {
    const raiseTo = Math.min(input.competitorPriceCents - 1, ceiling);
    if (raiseTo > current)
      return {
        ...base,
        floorCents: floor,
        proposedCents: raiseTo,
        action: "raise",
        reason: "we hold koopblok — raise toward competitor, capped by ceiling",
      };
  }
  return {
    ...base,
    floorCents: floor,
    proposedCents: current,
    action: "hold",
    reason: "price within floor/ceiling, no winning move",
  };
}

export class RepricerLog {
  readonly entries: (RepriceDecision & { at: string })[] = [];
  run(engine: MotherStockEngine, inputs: Map<string, RepricerInput>): RepriceDecision[] {
    const out = engine.children.map((c) => {
      const d = repriceChild(
        engine,
        c,
        inputs.get(`${c.sellerAccount}:${c.ean}`) ?? {
          commissionPct: null,
          shippingCents: null,
          returnsCents: null,
          competitorPriceCents: null,
          weHoldKoopblok: false,
          ceilingCents: null,
        },
      );
      this.entries.push({ ...d, at: new Date().toISOString() });
      return d;
    });
    return out;
  }
}

// ---------- 3. Returns portal basics ----------
export type ReturnDisposition = "restock" | "repair" | "dispose";
export interface ReturnCase {
  id: string;
  account: string;
  orderId: string;
  ean: string;
  units: number;
  reason: string;
  state: "requested" | "label_issued" | "received" | "inspected" | "closed";
  label: { tracking: string; simulated: true } | null;
  disposition: ReturnDisposition | null;
  refundState: "pending" | "approved" | "paid_simulated" | "rejected";
  motherRestocked: boolean;
}

export class ReturnsPortal {
  readonly cases: ReturnCase[] = [];
  private seq = 0;
  constructor(readonly engine: MotherStockEngine) {}

  request(
    account: string,
    orderId: string,
    ean: string,
    units: number,
    reason: string,
  ): ReturnCase {
    const c: ReturnCase = {
      id: `RET-${++this.seq}`,
      account,
      orderId,
      ean,
      units,
      reason,
      state: "requested",
      label: null,
      disposition: null,
      refundState: "pending",
      motherRestocked: false,
    };
    this.cases.push(c);
    return c;
  }

  issueLabel(id: string): ReturnCase {
    const c = this.get(id);
    if (c.state !== "requested") throw new Error(`return ${id} is ${c.state}`);
    c.label = { tracking: `SIM-RET-${c.id}`, simulated: true };
    c.state = "label_issued";
    return c;
  }

  receive(id: string): ReturnCase {
    const c = this.get(id);
    if (c.state !== "label_issued") throw new Error(`return ${id} is ${c.state}`);
    c.state = "received";
    return c;
  }

  /**
   * Inspect + disposition. Mother stock is restocked ONLY on restock
   * disposition (all recipe components, via the shipped reservation).
   * Repair/dispose never restock. Refund approved on inspection.
   */
  inspect(id: string, disposition: ReturnDisposition): ReturnCase {
    const c = this.get(id);
    if (c.state !== "received") throw new Error(`return ${id} is ${c.state}`);
    c.disposition = disposition;
    c.state = "inspected";
    if (disposition === "restock") {
      this.engine.restockReturn(c.orderId, c.ean);
      c.motherRestocked = true;
    }
    c.refundState = "approved";
    return c;
  }

  close(id: string): ReturnCase {
    const c = this.get(id);
    if (c.state !== "inspected") throw new Error(`return ${id} is ${c.state}`);
    c.state = "closed";
    if (c.refundState === "approved") c.refundState = "paid_simulated";
    return c;
  }

  private get(id: string): ReturnCase {
    const c = this.cases.find((x) => x.id === id);
    if (!c) throw new Error(`unknown return ${id}`);
    return c;
  }
}

// ---------- 4. Fair scarcity allocation ----------
export interface ScarcityDemand {
  accountId: string;
  /** Pieces this account wants to show/sell from the mother. */
  demand: number;
  /** Guaranteed reserve protected first. */
  guaranteedReserve?: number;
}

/**
 * FAIR allocation of scarce mother pieces (adopted default).
 * Guarantees are honoured first (capped by demand and availability,
 * scaled fairly if guarantees alone exceed stock). The remainder is
 * dealt one piece at a time round-robin, starting at `rotationStart`
 * which advances each cycle — over cycles every account gets its
 * turn first, so none is starved. Deterministic and auditable.
 */
export function allocateFairScarcity(
  availablePieces: number,
  demands: ScarcityDemand[],
  rotationStart = 0,
): { allocations: Map<string, number>; nextRotationStart: number } {
  const allocations = new Map(demands.map((d) => [d.accountId, 0]));
  let remaining = Math.max(0, availablePieces);
  const want = (d: ScarcityDemand) => Math.max(0, d.demand - (allocations.get(d.accountId) ?? 0));

  // Guarantees first; if they exceed stock, deal them round-robin too.
  const guaranteeTotal = demands.reduce(
    (n, d) => n + Math.min(d.guaranteedReserve ?? 0, d.demand),
    0,
  );
  if (guaranteeTotal <= remaining) {
    for (const d of demands) {
      const g = Math.min(d.guaranteedReserve ?? 0, d.demand);
      allocations.set(d.accountId, g);
      remaining -= g;
    }
  } else {
    remaining = dealRoundRobin(demands, allocations, remaining, rotationStart, (d) =>
      Math.min(d.guaranteedReserve ?? 0, d.demand),
    );
  }
  // Remainder: fair rotation, one piece at a time.
  remaining = dealRoundRobin(demands, allocations, remaining, rotationStart, (d) => d.demand);
  void want;
  return {
    allocations,
    nextRotationStart: demands.length ? (rotationStart + 1) % demands.length : 0,
  };
}

function dealRoundRobin(
  demands: ScarcityDemand[],
  allocations: Map<string, number>,
  remaining: number,
  rotationStart: number,
  capOf: (d: ScarcityDemand) => number,
): number {
  let guard = 0;
  while (remaining > 0 && guard++ < 100000) {
    let dealt = false;
    for (let k = 0; k < demands.length && remaining > 0; k++) {
      const d = demands[(rotationStart + k) % demands.length] as ScarcityDemand;
      const cur = allocations.get(d.accountId) ?? 0;
      if (cur < capOf(d)) {
        allocations.set(d.accountId, cur + 1);
        remaining -= 1;
        dealt = true;
      }
    }
    if (!dealt) break;
  }
  return remaining;
}
