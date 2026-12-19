/**
 * bol write activation PREPARATION (Sam: «خلصيهم»).
 * Write paths are shaped and dry-run-diffed here; execution stays behind
 * BOL_WRITE_ENABLED=false (src/lib/bol.server.ts assertBolWritesEnabled).
 * Activation requires Sam's explicit approval + flipping that flag in a
 * reviewed change. Kill switch: flag false = every execute() throws
 * before any network call. Every planned write is audit-logged.
 */
export const BOL_WRITE_KILL_SWITCH = { enabled: false } as const;

export type BolWriteKind = "stock" | "price" | "label" | "ship";
export interface PlannedWrite {
  kind: BolWriteKind;
  sellerAccount: string;
  endpoint: string;
  method: "PUT" | "POST";
  payload: Record<string, unknown>;
  /** Human diff vs current known state, for Sam's review. */
  diff: string;
  idempotencyKey: string;
}

export function planStockWrite(input: {
  sellerAccount: string;
  offerId: string;
  currentQty: number | null;
  targetQty: number;
}): PlannedWrite {
  return {
    kind: "stock",
    sellerAccount: input.sellerAccount,
    endpoint: `/retailer/offers/${input.offerId}/stock`,
    method: "PUT",
    payload: { amount: input.targetQty, managedByRetailer: true },
    diff: `stock ${input.currentQty ?? "غير مثبت"} -> ${input.targetQty}`,
    idempotencyKey: `stock:${input.sellerAccount}:${input.offerId}:${input.targetQty}`,
  };
}
export function planPriceWrite(input: {
  sellerAccount: string;
  offerId: string;
  currentCents: number | null;
  targetCents: number;
  floorCents: number;
}): PlannedWrite {
  if (input.targetCents < input.floorCents)
    throw new Error(`price ${input.targetCents} below floor ${input.floorCents} — blocked`);
  return {
    kind: "price",
    sellerAccount: input.sellerAccount,
    endpoint: `/retailer/offers/${input.offerId}/price`,
    method: "PUT",
    payload: { pricing: { bundlePrices: [{ quantity: 1, unitPrice: input.targetCents / 100 }] } },
    diff: `price ${input.currentCents ?? "غير مثبت"}c -> ${input.targetCents}c (floor ${input.floorCents}c)`,
    idempotencyKey: `price:${input.sellerAccount}:${input.offerId}:${input.targetCents}`,
  };
}
export function planLabelWrite(input: {
  sellerAccount: string;
  orderItems: { orderItemId: string; quantity?: number }[];
  shippingLabelOfferId: string;
}): PlannedWrite {
  return {
    kind: "label",
    sellerAccount: input.sellerAccount,
    endpoint: "/retailer/shipping-labels",
    method: "POST",
    payload: { orderItems: input.orderItems, shippingLabelOfferId: input.shippingLabelOfferId },
    diff: `buy bol label offer ${input.shippingLabelOfferId} for ${input.orderItems.length} item(s)`,
    idempotencyKey: `label:${input.sellerAccount}:${input.shippingLabelOfferId}`,
  };
}

export interface WriteAuditEntry {
  at: string;
  kind: BolWriteKind;
  sellerAccount: string;
  diff: string;
  outcome: "dry_run" | "blocked_kill_switch";
}
export class BolWritePlanner {
  audit: WriteAuditEntry[] = [];
  /** Dry-run preview: exact payloads + diffs, zero network. */
  preview(writes: PlannedWrite[]): PlannedWrite[] {
    for (const w of writes)
      this.audit.push({
        at: new Date().toISOString(),
        kind: w.kind,
        sellerAccount: w.sellerAccount,
        diff: w.diff,
        outcome: "dry_run",
      });
    return writes;
  }
  /** Execution gate: kill switch off => throw before any fetch, always. */
  async execute(_writes: PlannedWrite[]): Promise<never> {
    for (const w of _writes)
      this.audit.push({
        at: new Date().toISOString(),
        kind: w.kind,
        sellerAccount: w.sellerAccount,
        diff: w.diff,
        outcome: "blocked_kill_switch",
      });
    throw new Error(
      "BOL_WRITE_ENABLED=false — activation waits Sam explicit approval; nothing sent to bol",
    );
  }
}
