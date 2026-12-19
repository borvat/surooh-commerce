/**
 * bol MCP data shapes — grounded in the direct READ-ONLY bol MCP
 * (53 read tools, proven live 2026-12-19 while building Phase 2):
 * - get_inventory: { ean, title, regularStock, gradedStock } per item
 *   (LVB pool; title is the bol child name snapshot source).
 * - list_orders: orderId, placedAt, items[{ ean, quantity }], filters
 *   fulfilmentMethod FBR|FBB|ALL, status OPEN|SHIPPED|ALL.
 * - get_commission structuredContent: { ean, condition, unitPrice,
 *   fixedAmount, percentage, totalCost } — per-EAN commission rule.
 * Read-only only; nothing here writes to bol.
 */
import type { BolOrderPayload } from "./phase2";

export interface BolInventoryItem {
  ean: string;
  title: string;
  regularStock: number;
  gradedStock: number;
}
export interface BolCommission {
  ean: string;
  condition: string;
  unitPrice: number;
  fixedAmount: number;
  percentage: number;
  totalCost: number;
}
export interface BolOrderItemShape {
  ean: string;
  quantity: number;
  reference?: string;
}
export interface BolOrderShape {
  orderId: string;
  placedAt: string;
  fulfilmentMethod: "FBR" | "FBB";
  items: BolOrderItemShape[];
}

/** Map a bol order (MCP shape) to the platform import payload. FBB never deducts mother. */
export function bolOrderToImport(account: string, order: BolOrderShape): BolOrderPayload | null {
  if (order.fulfilmentMethod === "FBB") return null;
  return {
    account,
    orderId: order.orderId,
    lines: order.items.map((i) => ({
      ean: i.ean,
      ...(i.reference ? { reference: i.reference } : {}),
      quantity: i.quantity,
    })),
  };
}

/** Effective per-EAN commission % incl. fixed fee at a price (repricer input). */
export function effectiveCommissionPct(c: BolCommission, priceCents: number): number {
  if (priceCents <= 0) return c.percentage;
  const fixedCents = Math.round(c.fixedAmount * 100);
  return Math.round((c.percentage + (fixedCents / priceCents) * 100) * 100) / 100;
}

/** Child name snapshot from bol inventory title (read-only mirror). */
export function childSnapshotFromInventory(item: BolInventoryItem, fetchedAt: string) {
  return {
    name: item.title,
    imageUrl: null,
    fetchedAt,
    lvbStock: item.regularStock + item.gradedStock,
  };
}
