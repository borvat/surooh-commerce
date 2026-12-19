/**
 * Mother stock — one recipe engine, three scenarios:
 * 1. Mother → many EANs: 10 bol EAN offers, one mother pool.
 * 2. One EAN → many components: bundle EAN = 2×A + 1×B.
 * 3. Multi-pack EAN: pack of N = recipe with one component, qty N.
 * Mother quantity IS children quantity: one number at the mother,
 * every child mirrors it (pack/bundle derived by recipe). No child
 * stock of its own. Every offer has a recipe: [{motherId, qtyPerUnit}]. Availability =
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
  /** OUR canonical SKU/reference — single source of truth (sku field). */
  supplierReference?: string | null;
  internalBarcode?: string | null;
  /** Mother base product price (cents, ex VAT): cost/base of core product. */
  basePriceCents?: number | null;
  /** Mother name/image are OURS and editable. */
  imageUrl?: string | null;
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
  /**
   * COPIED from the mother: the mother owns the base SKU/reference and
   * every child (EAN/bundle/pack, any bol account) copies it. EAN
   * distinguishes the offer; SKU/reference identifies the mother family.
   * Never an independent per-account identity.
   */
  accountReference?: string | null;
  /** LVB/FBB pool at bol for this account — separate, never mother stock. */
  lvbStock?: number | null;
  /** Blocked when its reference points at two mothers until Sam resolves. */
  referenceConflict?: boolean;
  /** Child's OWN selling price (cents incl. VAT as on bol). Independent
   * per EAN/account; pack/bundle priced on their own, never auto-multiplied. */
  priceCents?: number | null;
  /** Child name/image: pulled from bol as-is, READ-ONLY mirror. */
  bolName?: string | null;
  bolImageUrl?: string | null;
  bolDataFetchedAt?: string | null;
}

export type LedgerEvent = "reserve" | "ship" | "release" | "restock" | "correction";

export interface LedgerEntry {
  motherId: string;
  motherSku?: string;
  sellerAccount?: string | null;
  accountReference?: string | null;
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
  sellerAccount?: string;
  accountReference?: string | null;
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
    readonly options: MotherEngineOptions = {},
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
    if (
      c.paused ||
      c.mappingStatus !== "CONFIRMED" ||
      c.fulfillment === "FBB" ||
      c.referenceConflict ||
      !c.recipe.length
    )
      return 0;
    const raw = Math.min(
      ...c.recipe.map((l) =>
        Math.floor(this.accountPool(c.sellerAccount, l.motherId) / l.qtyPerUnit),
      ),
    );
    if (c.stockFloor != null && raw <= c.stockFloor) return 0;
    return Math.min(raw, c.stockCap ?? Number.POSITIVE_INFINITY, BOL_STOCK_CAP);
  }

  targets(): Map<string, number> {
    return new Map(this.children.map((c) => [c.ean, this.offerAvailability(c)]));
  }

  childOffer(ean: string, sellerAccount?: string): ChildOffer {
    const matches = this.children.filter(
      (x) => x.ean === ean && (!sellerAccount || x.sellerAccount === sellerAccount),
    );
    if (!matches.length)
      throw new Error(`unknown EAN ${ean}${sellerAccount ? ` on account ${sellerAccount}` : ""}`);
    if (matches.length > 1 && !sellerAccount)
      throw new Error(`EAN ${ean} exists on multiple bol accounts — account required`);
    return matches[0] as ChildOffer;
  }
  private child(ean: string, sellerAccount?: string): ChildOffer {
    return this.childOffer(ean, sellerAccount);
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
      motherSku: mother.sku,
      sellerAccount: c?.sellerAccount ?? null,
      accountReference: c?.accountReference ?? null,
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
  reserve(
    ean: string,
    units: number,
    orderRef: string,
    sellerAccount?: string,
  ): Promise<Reservation> {
    const run = () => {
      const key = `${sellerAccount ?? ""}:${orderRef}:${ean}`;
      const existing = this.reservations.get(key);
      if (existing) return existing;
      const c = this.child(ean, sellerAccount);
      if (c.referenceConflict)
        throw new Error(`reference conflict on ${ean} — push/sale blocked until resolved`);
      if (c.fulfillment === "FBB") throw new Error("FBB/LVB never deducts mother stock");
      if (c.mappingStatus !== "CONFIRMED") throw new Error(`EAN ${ean} mapping not confirmed`);
      if (units <= 0) throw new Error("units must be positive");
      for (const line of c.recipe) {
        const need = line.qtyPerUnit * units;
        const pool = this.accountPool(c.sellerAccount, line.motherId);
        if (pool < need)
          throw new Error(
            `insufficient mother stock ${this.mother(line.motherId).sku} for account ${c.sellerAccount}: need ${need} pieces, account pool ${pool} (mother available ${this.available(line.motherId)})`,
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
        sellerAccount: c.sellerAccount,
        accountReference: c.accountReference ?? null,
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
    const r = [...this.reservations.values()].find((x) => x.orderRef === orderRef && x.ean === ean);
    if (!r) throw new Error(`no reservation ${orderRef}:${ean}`);
    if (r.state !== from) throw new Error(`reservation is ${r.state}, expected ${from}`);
    const c = this.child(ean, r.sellerAccount);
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

  // ---- Multi-account + SKU/reference identity ----
  readonly reviewQueue: ReviewQueueItem[] = [];

  accounts(): BolAccount[] {
    if (this.options.accounts?.length) return this.options.accounts;
    return [...new Set(this.children.map((c) => c.sellerAccount))].map((id) => ({
      id,
      name: id,
      credentialRef: `bol-${id.toLowerCase()}`,
      priority: 0,
      marginScore: 0,
      active: true,
    }));
  }

  private policy(accountId: string, motherId: string): AccountMotherPolicy | undefined {
    return this.options.policies?.find((x) => x.accountId === accountId && x.motherId === motherId);
  }

  /**
   * Pieces of a mother this account may sell/push right now.
   * Other accounts' guaranteed reserves are protected; own cap applies.
   * Under scarcity (available <= threshold): fair = equal split between
   * active accounts selling this mother; margin = best marginScore takes
   * all above others' guarantees. Default fair, threshold 0 = off.
   */
  accountPool(accountId: string, motherId: string): number {
    const avail = this.available(motherId);
    const othersGuarantee = (this.options.policies ?? [])
      .filter((x) => x.motherId === motherId && x.accountId !== accountId)
      .reduce((n, x) => n + (x.guaranteedReserve ?? 0), 0);
    let pool = Math.max(0, avail - othersGuarantee);
    const scarcity = this.options.scarcity;
    if (scarcity && avail > 0 && avail <= scarcity.threshold) {
      const sellers = [
        ...new Set(
          this.children
            .filter(
              (c) =>
                c.fulfillment === "FBR" &&
                c.mappingStatus === "CONFIRMED" &&
                c.recipe.some((l) => l.motherId === motherId),
            )
            .map((c) => c.sellerAccount),
        ),
      ];
      if (sellers.length > 1) {
        if (scarcity.mode === "margin") {
          const best = [...this.accounts()]
            .filter((a) => sellers.includes(a.id))
            .sort((a, b) => (b.marginScore ?? 0) - (a.marginScore ?? 0))[0];
          if (best && best.id !== accountId)
            pool = Math.min(pool, this.policy(accountId, motherId)?.guaranteedReserve ?? 0);
        } else {
          pool = Math.min(pool, Math.ceil(avail / sellers.length));
        }
      }
    }
    const cap = this.policy(accountId, motherId)?.accountCap;
    if (cap != null) pool = Math.min(pool, cap);
    return pool;
  }

  targetsByAccount(): Map<string, number> {
    return new Map(
      this.children.map((c) => [`${c.sellerAccount}:${c.ean}`, this.offerAvailability(c)]),
    );
  }

  ledgerForAccount(accountId: string): LedgerEntry[] {
    return this.ledger.filter((l) => l.sellerAccount === accountId);
  }

  /** All references that resolve to a mother: canonical, supplier, barcode, aliases, EANs, account refs. */
  referencesFor(motherId: string): { kind: string; value: string; accountId?: string }[] {
    const m = this.mother(motherId);
    const out: { kind: string; value: string; accountId?: string }[] = [
      { kind: "canonical_sku", value: m.sku },
    ];
    if (m.supplierReference) out.push({ kind: "supplier_ref", value: m.supplierReference });
    if (m.internalBarcode) out.push({ kind: "internal_barcode", value: m.internalBarcode });
    for (const a of this.options.aliases ?? [])
      if (a.motherId === motherId)
        out.push({
          kind: a.kind,
          value: a.value,
          ...(a.accountId ? { accountId: a.accountId } : {}),
        });
    for (const c of this.children)
      if (c.recipe.some((l) => l.motherId === motherId)) {
        out.push({ kind: "ean", value: c.ean, accountId: c.sellerAccount });
        out.push({
          kind: "copied_mother_ref",
          value: this.inheritedReference(c),
          accountId: c.sellerAccount,
        });
      }
    return out;
  }

  /** Search by any reference/EAN/SKU (case-insensitive, exact or prefix). */
  searchMothers(query: string): MotherProduct[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return [...this.mothers.values()].filter((m) =>
      this.referencesFor(m.id).some((r) => r.value.toLowerCase().startsWith(q)),
    );
  }

  /**
   * The mother owns the base SKU/reference; every child copies it.
   * Primary mother = first recipe line (bundle children copy their
   * primary mother's reference; components keep their own in ledger).
   */
  inheritedReference(c: ChildOffer): string {
    return this.mother(c.recipe[0]?.motherId ?? "").sku;
  }

  /** Copy mother SKU/reference down to all children. Returns drift fixed. */
  syncChildReferences(): number {
    let fixed = 0;
    for (const c of this.children) {
      const ref = this.inheritedReference(c);
      if (c.accountReference !== ref) {
        c.accountReference = ref;
        fixed += 1;
      }
      c.referenceConflict = false;
    }
    return fixed;
  }

  readonly skuHistory: { motherId: string; from: string; to: string; at: string }[] = [];

  /** Change mother SKU/reference: propagates to every child, with history. */
  renameMotherSku(motherId: string, newSku: string): void {
    const m = this.mother(motherId);
    if (!newSku.trim()) throw new Error("SKU/reference must not be empty");
    if ([...this.mothers.values()].some((x) => x.id !== motherId && x.sku === newSku))
      throw new Error(`SKU/reference ${newSku} already belongs to another mother`);
    this.skuHistory.push({ motherId, from: m.sku, to: newSku, at: new Date().toISOString() });
    m.sku = newSku;
    this.syncChildReferences();
  }

  /**
   * Resolve an incoming order line. SKU/reference identifies the mother
   * family (copied to children); EAN distinguishes the offer.
   * Order: account+EAN (exact offer, reference must match mother copy)
   * -> account+mother reference when it selects exactly one offer ->
   * review queue. Never Stockitup SKU/title; unknown never auto-bound.
   * A child whose stored reference drifted from its mother is blocked
   * until syncChildReferences() re-copies it.
   */
  resolveOffer(
    accountId: string,
    ref: { accountReference?: string; ean?: string },
  ): { status: "resolved" | "review" | "conflict"; offer?: ChildOffer; reason: string } {
    const drifted = (c: ChildOffer) =>
      c.accountReference != null && c.accountReference !== this.inheritedReference(c);
    if (ref.ean) {
      const matches = this.children.filter(
        (c) => c.sellerAccount === accountId && c.ean === ref.ean,
      );
      const only = matches.length === 1 ? matches[0] : undefined;
      if (only && drifted(only)) {
        only.referenceConflict = true;
        return {
          status: "conflict",
          reason: `child reference ${only.accountReference} drifted from mother ${this.inheritedReference(only)} — blocked until re-copied`,
        };
      }
      if (
        only &&
        only.mappingStatus === "CONFIRMED" &&
        (!ref.accountReference || ref.accountReference === this.inheritedReference(only))
      )
        return { status: "resolved", offer: only, reason: "ean+account, mother reference copied" };
      if (matches.length)
        return { status: "review", reason: "EAN matched but mapping/reference unconfirmed" };
    }
    if (ref.accountReference) {
      const family = this.children.filter(
        (c) => c.sellerAccount === accountId && this.inheritedReference(c) === ref.accountReference,
      );
      const onlyFam = family.length === 1 ? family[0] : undefined;
      if (onlyFam && onlyFam.mappingStatus === "CONFIRMED" && !drifted(onlyFam))
        return { status: "resolved", offer: onlyFam, reason: "mother reference selects one offer" };
      if (family.length > 1)
        return {
          status: "review",
          reason: `mother reference ${ref.accountReference} is a family of ${family.length} EANs on ${accountId} — EAN required to distinguish the offer`,
        };
    }
    this.reviewQueue.push({
      accountId,
      accountReference: ref.accountReference ?? null,
      ean: ref.ean ?? null,
      reason: "unknown identity — queued for Sam, never auto-bound, nothing deducted",
      at: new Date().toISOString(),
    });
    return { status: "review", reason: "unknown identity queued" };
  }

  /** Import one order line by identity; unknown/conflict deducts nothing. */
  async importOrderLine(
    accountId: string,
    ref: { accountReference?: string; ean?: string },
    units: number,
    orderRef: string,
  ): Promise<Reservation> {
    const r = this.resolveOffer(accountId, ref);
    if (r.status !== "resolved" || !r.offer)
      throw new Error(`order line not bound (${r.status}): ${r.reason}`);
    return this.reserve(r.offer.ean, units, orderRef, accountId);
  }

  // ---- Pricing: mother base price, each child its own price ----
  /** Cost base of one child unit = sum(mother base price x pieces). Null if any base missing. */
  childCostBaseCents(c: ChildOffer): number | null {
    let total = 0;
    for (const l of c.recipe) {
      const base = this.mother(l.motherId).basePriceCents;
      if (base == null) return null;
      total += base * l.qtyPerUnit;
    }
    return total;
  }

  /** Margin per child: own price vs mother base x pieces. Null = «غير مثبت» inputs. */
  childMargin(c: ChildOffer): { marginCents: number; marginPct: number } | null {
    const cost = this.childCostBaseCents(c);
    if (cost == null || c.priceCents == null) return null;
    const marginCents = c.priceCents - cost;
    return {
      marginCents,
      marginPct: c.priceCents > 0 ? Math.round((marginCents / c.priceCents) * 1000) / 10 : 0,
    };
  }

  /** Repricer floor for a child, derived from mother base (min margin %). */
  childPriceFloorCents(c: ChildOffer, minMarginPct = 25): number | null {
    const cost = this.childCostBaseCents(c);
    if (cost == null) return null;
    return Math.ceil(cost / (1 - minMarginPct / 100));
  }

  /** Change ONE child's price; siblings and mother untouched. */
  setChildPrice(ean: string, sellerAccount: string, priceCents: number): void {
    if (priceCents < 0) throw new Error("price must not be negative");
    this.childOffer(ean, sellerAccount).priceCents = priceCents;
  }

  // ---- Name/image: mother editable (ours), child read-only from bol ----
  readonly bolDataChangeLog: {
    ean: string;
    sellerAccount: string;
    field: "name" | "image";
    from: string | null;
    to: string | null;
    at: string;
  }[] = [];

  editMother(motherId: string, patch: { name?: string; imageUrl?: string | null }): void {
    const m = this.mother(motherId);
    if (patch.name !== undefined) m.name = patch.name;
    if (patch.imageUrl !== undefined) m.imageUrl = patch.imageUrl;
    // Child bol name/image deliberately NOT touched.
  }

  /** Child name/image cannot be edited — they come from bol. Always rejects. */
  editChildBolData(): never {
    throw new Error("child name/image are pulled from bol and are read-only");
  }

  /** Refresh child snapshot from bol (read-only source); changes logged. */
  refreshChildFromBol(
    ean: string,
    sellerAccount: string,
    bol: { name: string; imageUrl: string | null },
    fetchedAt = new Date().toISOString(),
  ): boolean {
    const c = this.childOffer(ean, sellerAccount);
    let changed = false;
    if (c.bolName !== bol.name) {
      this.bolDataChangeLog.push({
        ean,
        sellerAccount,
        field: "name",
        from: c.bolName ?? null,
        to: bol.name,
        at: fetchedAt,
      });
      c.bolName = bol.name;
      changed = true;
    }
    if ((c.bolImageUrl ?? null) !== bol.imageUrl) {
      this.bolDataChangeLog.push({
        ean,
        sellerAccount,
        field: "image",
        from: c.bolImageUrl ?? null,
        to: bol.imageUrl,
        at: fetchedAt,
      });
      c.bolImageUrl = bol.imageUrl;
      changed = true;
    }
    c.bolDataFetchedAt = fetchedAt;
    return changed;
  }

  /**
   * Losing child, distinguished from the mother base price: child price
   * must cover sum(mother base x pieces) + channel costs where known
   * (commission/shipping/returns). Missing channel inputs are NOT
   * invented: flag on base-price basis only and label the basis.
   */
  childLoss(
    c: ChildOffer,
    channel?: { commissionCents?: number; shippingCents?: number; returnsCents?: number },
  ): {
    losing: boolean;
    lossPerSaleCents: number;
    basis: "base_only" | "base_plus_channel";
    suggestedMinPriceCents: number | null;
  } | null {
    const cost = this.childCostBaseCents(c);
    if (cost == null || c.priceCents == null) return null; // غير مثبت
    const channelKnown =
      channel != null &&
      channel.commissionCents != null &&
      channel.shippingCents != null &&
      channel.returnsCents != null;
    const channelCost = channelKnown
      ? (channel.commissionCents ?? 0) + (channel.shippingCents ?? 0) + (channel.returnsCents ?? 0)
      : 0;
    const totalCost = cost + channelCost;
    const loss = totalCost - c.priceCents;
    return {
      losing: loss > 0,
      lossPerSaleCents: Math.max(0, loss),
      basis: channelKnown ? "base_plus_channel" : "base_only",
      suggestedMinPriceCents: this.childPriceFloorCents(c, 25),
    };
  }

  /** «الخسرانين»: every losing child across mothers/accounts, worst first. */
  losingChildren(
    channelFor?: (c: ChildOffer) => {
      commissionCents?: number;
      shippingCents?: number;
      returnsCents?: number;
    },
  ): {
    offer: ChildOffer;
    lossPerSaleCents: number;
    basis: string;
    suggestedMinPriceCents: number | null;
  }[] {
    return this.children
      .map((c) => ({ offer: c, loss: this.childLoss(c, channelFor?.(c)) }))
      .filter((x) => x.loss?.losing)
      .map((x) => ({
        offer: x.offer,
        lossPerSaleCents: x.loss?.lossPerSaleCents ?? 0,
        basis: x.loss?.basis ?? "base_only",
        suggestedMinPriceCents: x.loss?.suggestedMinPriceCents ?? null,
      }))
      .sort((a, b) => b.lossPerSaleCents - a.lossPerSaleCents);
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

// ---- Bol accounts as channels (account = sales channel, NOT warehouse) ----
export interface BolAccount {
  id: string;
  name: string;
  /** Credential referenced by NAME only (vault/env key name) — never a secret. */
  credentialRef: string;
  priority: number;
  /** Net-margin score for scarcity policy (per-EAN commission based). */
  marginScore?: number;
  active: boolean;
}

export interface AccountMotherPolicy {
  accountId: string;
  motherId: string;
  /** Pieces protected for this account against other accounts. */
  guaranteedReserve?: number;
  /** Max pieces this account may show/sell from this mother. */
  accountCap?: number | null;
}

export interface ReferenceAlias {
  motherId: string;
  kind: "old_sku" | "supplier_ref" | "ean" | "account_ref" | "internal_barcode";
  value: string;
  accountId?: string;
}

export interface ReviewQueueItem {
  accountId: string;
  accountReference: string | null;
  ean: string | null;
  reason: string;
  at: string;
}

export interface MotherEngineOptions {
  accounts?: BolAccount[];
  policies?: AccountMotherPolicy[];
  aliases?: ReferenceAlias[];
  scarcity?: { mode: "fair" | "margin"; threshold: number };
}

export interface AccountPushRow extends PushRow {
  sellerAccount: string;
  accountReference: string | null;
  idempotencyKey: string;
  state: "queued" | "sent" | "failed";
  attempts: number;
  error?: string;
}

/** Simulated pushes grouped per account; conflict/FBB/unconfirmed excluded. */
export function planAccountPushes(engine: MotherStockEngine): AccountPushRow[] {
  return engine.children
    .filter(
      (c) => c.fulfillment === "FBR" && c.mappingStatus === "CONFIRMED" && !c.referenceConflict,
    )
    .map((c) => ({ c, target: engine.offerAvailability(c) }))
    .filter(({ c, target }) => target !== (c.lastPushedQty ?? -1))
    .map(({ c, target }) => ({
      childOfferId: c.id,
      ean: c.ean,
      bolOfferId: c.bolOfferId,
      sellerAccount: c.sellerAccount,
      accountReference: c.accountReference ?? null,
      payload: { amount: target, managedByRetailer: true as const },
      simulated: true as const,
      idempotencyKey: `${c.sellerAccount}:${c.bolOfferId}:${target}`,
      state: "queued" as const,
      attempts: 0,
    }));
}

/**
 * Dispatch simulated pushes with per-account failure isolation: one
 * account failing never blocks others; failed rows stay queued for
 * retry, sent rows are idempotent (re-dispatch is a no-op).
 */
export function dispatchAccountPushes(
  rows: AccountPushRow[],
  failingAccounts: Set<string> = new Set(),
): { sent: number; failed: number } {
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    if (row.state === "sent") continue;
    row.attempts += 1;
    if (failingAccounts.has(row.sellerAccount)) {
      row.state = "failed";
      row.error = `simulated bol API failure for account ${row.sellerAccount}`;
      failed += 1;
    } else {
      row.state = "sent";
      delete row.error;
      sent += 1;
    }
  }
  return { sent, failed };
}
