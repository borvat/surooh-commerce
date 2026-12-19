/**
 * bol shipping labels: Verzenden via bol (VVB) + regular bol labels.
 * Sam's correction 2026-12-19: bol itself gives shipping labels — the
 * platform must offer them beside own-carrier (Sendcloud-shaped) labels.
 *
 * Grounded in bol Retailer API docs (api.bol.com, v10):
 * 1. POST delivery-options {orderItems:[{orderItemId, quantity?}]} ->
 *    deliveryOptions[] {shippingLabelOfferId, labelPrice, validUntilDate,
 *    packageRestrictions, transporterCode, labelType, recommended,
 *    handoverDetails?{meetsCustomerExpectations, earliestHandoverDateTime,
 *    latestHandoverDateTime, collectionMethod}}.
 *    FbB/LVB items and cross-order sets yield no options; cross-border
 *    NL->BE is filtered by bol to labels valid for that route.
 * 2. POST shipping-labels {orderItems, shippingLabelOfferId} -> async
 *    process; on SUCCESS entityId = shippingLabelId.
 * 3. GET/HEAD shipping-labels/{id} -> PDF + X-Track-And-Trace-Code /
 *    X-Transporter-Code headers.
 * 4. Ship: orderItems + shippingLabelId (no transport element; bol fills
 *    it) OR transporterCode+trackAndTrace for own labels. Payment for a
 *    bol label happens when the shipment is registered with the label id.
 * VVB: offer deliveryCode=VVB (FBR only), order fulfilment
 * distributionParty says bol vs retailer ships; transporters TNT
 * (PostNL), DHLFORYOU, AMPERE; labelTypes PARCEL / MAILBOX; pickup
 * points and evening delivery are parcel-only and cannot mix/mailbox.
 *
 * Everything here is SIMULATED: no live label purchase, bol writes stay
 * disabled. Payloads are exact-shaped and recorded for review.
 */

export type ShippingMethod = "vvb" | "bol_label" | "own_carrier" | "lvb";
export type TransporterCode = "TNT" | "DHLFORYOU" | "AMPERE" | "TNT_BRIEF" | "DPD" | "GLS";
export type LabelType = "PARCEL" | "MAILBOX";

export interface BolOrderItemRef {
  orderItemId: string;
  quantity?: number;
}
export interface HandoverDetails {
  meetsCustomerExpectations: boolean;
  earliestHandoverDateTime: string;
  latestHandoverDateTime: string;
  collectionMethod: "DROP_OFF" | "PICK_UP";
}
export interface DeliveryOption {
  shippingLabelOfferId: string;
  labelPriceCents: number;
  validUntilDate: string;
  transporterCode: TransporterCode;
  labelType: LabelType;
  recommended: boolean;
  /** Countries this label may ship to; bol filters cross-border itself. */
  destinationCountries: string[];
  packageRestrictions: { maxWeightGrams: number | null; maxLengthCm: number | null };
  handoverDetails?: HandoverDetails;
  eveningOnly?: boolean;
  pickupPointOnly?: boolean;
}

export interface LabelOrderContext {
  sellerAccount: string;
  bolOrderId: string;
  orderItems: BolOrderItemRef[];
  /** FBR = retailer ships, FBB = Logistiek via bol (LVB). */
  fulfilmentMethod: "FBR" | "FBB";
  /** From order fulfilment.distributionParty: who must ship. */
  distributionParty: "BOL" | "RETAILER";
  destinationCountry: string;
  pickupPoint: boolean;
  timeFrameType: "REGULAR" | "EVENING";
  /** Account-level default; order choice overrides. */
  accountDefaultMethod: ShippingMethod;
  orderMethodOverride?: ShippingMethod;
  /** VVB registration is dashboard-only; unknown until Sam confirms. */
  vvbRegistered: boolean | null;
}

/** Method resolution: LVB and VVB orders are forced by bol, not chosen. */
export function resolveShippingMethod(ctx: LabelOrderContext): {
  method: ShippingMethod;
  reason: string;
} {
  if (ctx.fulfilmentMethod === "FBB")
    return { method: "lvb", reason: "Logistiek via bol: bol verzendt, geen label nodig" };
  if (ctx.distributionParty === "BOL")
    return { method: "vvb", reason: "Verzenden via bol order: distributionParty=BOL" };
  const chosen = ctx.orderMethodOverride ?? ctx.accountDefaultMethod;
  if (chosen === "lvb")
    return { method: "bol_label", reason: "FBR order kan geen LVB zijn; bol-label als fallback" };
  if (chosen === "vvb" && ctx.vvbRegistered !== true)
    return {
      method: "bol_label",
      reason: "VVB-registratie غير مثبت voor dit account; regulier bol-label",
    };
  return { method: chosen, reason: ctx.orderMethodOverride ? "orderkeuze" : "accountstandaard" };
}

/** Filter delivery options the way bol does, for preview/selection. */
export function filterDeliveryOptions(
  options: DeliveryOption[],
  ctx: LabelOrderContext,
): DeliveryOption[] {
  if (ctx.fulfilmentMethod === "FBB") return [];
  return options.filter((o) => {
    if (!o.destinationCountries.includes(ctx.destinationCountry)) return false;
    if (ctx.pickupPoint && o.labelType !== "PARCEL") return false;
    if (ctx.timeFrameType === "EVENING" && !(o.eveningOnly && o.labelType === "PARCEL"))
      return false;
    return true;
  });
}

export function pickDeliveryOption(options: DeliveryOption[]): DeliveryOption | null {
  if (options.length === 0) return null;
  const recommended = options.find((o) => o.recommended);
  if (recommended) return recommended;
  return [...options].sort((a, b) => a.labelPriceCents - b.labelPriceCents)[0] ?? null;
}

export interface PurchasedLabel {
  shippingLabelId: string;
  shippingLabelOfferId: string;
  sellerAccount: string;
  bolOrderId: string;
  method: "vvb" | "bol_label";
  transporterCode: TransporterCode;
  labelType: LabelType;
  trackAndTrace: string;
  labelPriceCents: number;
  /** Payment triggers at shipment registration, not at label creation. */
  charged: boolean;
  simulated: true;
  createPayload: Record<string, unknown>;
  printCount: number;
}

/**
 * Simulated label purchase with idempotency: same key returns the same
 * label (reprint never double-charges); charge recorded once, at ship.
 */
export class BolLabelService {
  private labels = new Map<string, PurchasedLabel>();
  private failures = new Set<string>();

  /** Simulate one account's bol API failing; others keep working. */
  failAccount(sellerAccount: string) {
    this.failures.add(sellerAccount);
  }
  healAccount(sellerAccount: string) {
    this.failures.delete(sellerAccount);
  }

  purchase(ctx: LabelOrderContext, option: DeliveryOption): PurchasedLabel {
    if (this.failures.has(ctx.sellerAccount))
      throw new Error(`bol API failure for account ${ctx.sellerAccount} (simulated)`);
    const { method } = resolveShippingMethod(ctx);
    if (method !== "vvb" && method !== "bol_label")
      throw new Error(`method ${method} does not buy a bol label`);
    const key = `${ctx.sellerAccount}:${ctx.bolOrderId}:${option.shippingLabelOfferId}`;
    const existing = this.labels.get(key);
    if (existing) return existing;
    const label: PurchasedLabel = {
      shippingLabelId: `SIM-LABEL-${this.labels.size + 1}`,
      shippingLabelOfferId: option.shippingLabelOfferId,
      sellerAccount: ctx.sellerAccount,
      bolOrderId: ctx.bolOrderId,
      method,
      transporterCode: option.transporterCode,
      labelType: option.labelType,
      trackAndTrace: `3SSIM${String(this.labels.size + 1).padStart(6, "0")}`,
      labelPriceCents: option.labelPriceCents,
      charged: false,
      simulated: true,
      createPayload: {
        orderItems: ctx.orderItems,
        shippingLabelOfferId: option.shippingLabelOfferId,
      },
      printCount: 0,
    };
    this.labels.set(key, label);
    return label;
  }

  /** Reprint = same label, same id, no new charge. */
  reprint(shippingLabelId: string): PurchasedLabel {
    const label = [...this.labels.values()].find((l) => l.shippingLabelId === shippingLabelId);
    if (!label) throw new Error(`unknown label ${shippingLabelId}`);
    label.printCount += 1;
    return label;
  }

  /** Ship confirmation payload; charge happens exactly here, once. */
  shipPayload(ctx: LabelOrderContext, label: PurchasedLabel): Record<string, unknown> {
    if (!label.charged) label.charged = true;
    return {
      orderItems: ctx.orderItems.map((i) => ({ orderItemId: i.orderItemId })),
      shippingLabelId: label.shippingLabelId,
      shipmentReference: `${ctx.sellerAccount}-${ctx.bolOrderId}`,
    };
  }

  /** Own-carrier ship payload: transport element, no shippingLabelId. */
  ownCarrierShipPayload(
    ctx: LabelOrderContext,
    transporterCode: string,
    trackAndTrace: string,
  ): Record<string, unknown> {
    if (ctx.distributionParty === "BOL")
      throw new Error("VVB order must ship with a Verzenden via bol label");
    return {
      orderItems: ctx.orderItems.map((i) => ({ orderItemId: i.orderItemId })),
      transport: { transporterCode, trackAndTrace },
      shipmentReference: `${ctx.sellerAccount}-${ctx.bolOrderId}`,
    };
  }

  totalChargedCents(): number {
    return [...this.labels.values()]
      .filter((l) => l.charged)
      .reduce((s, l) => s + l.labelPriceCents, 0);
  }
}

export interface BulkLabelJob {
  ctx: LabelOrderContext;
  option: DeliveryOption;
}
export interface BulkLabelResult {
  bolOrderId: string;
  sellerAccount: string;
  ok: boolean;
  label?: PurchasedLabel;
  error?: string;
}

/** Bulk print queue: one account failing never blocks the others. */
export function bulkPurchaseLabels(
  service: BolLabelService,
  jobs: BulkLabelJob[],
): BulkLabelResult[] {
  return jobs.map((job) => {
    try {
      const label = service.purchase(job.ctx, job.option);
      service.reprint(label.shippingLabelId);
      return {
        bolOrderId: job.ctx.bolOrderId,
        sellerAccount: job.ctx.sellerAccount,
        ok: true,
        label,
      };
    } catch (e) {
      return {
        bolOrderId: job.ctx.bolOrderId,
        sellerAccount: job.ctx.sellerAccount,
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  });
}

/** Label price flows into order margin; missing price stays unknown. */
export function marginAfterLabel(input: {
  revenueCents: number;
  productCostCents: number | null;
  commissionCents: number | null;
  labelPriceCents: number | null;
}): { marginCents: number | null; missing: string[] } {
  const missing: string[] = [];
  if (input.productCostCents == null) missing.push("inkoopprijs");
  if (input.commissionCents == null) missing.push("bol-commissie");
  if (input.labelPriceCents == null) missing.push("labelprijs");
  if (missing.length > 0) return { marginCents: null, missing };
  return {
    marginCents:
      input.revenueCents -
      (input.productCostCents as number) -
      (input.commissionCents as number) -
      (input.labelPriceCents as number),
    missing,
  };
}
