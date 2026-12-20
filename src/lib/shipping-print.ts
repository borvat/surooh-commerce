import type { Line, Sale } from "./commerce";
import type { ShipmentOrder } from "./order-view";

export type ShippingGroup = {
  order: ShipmentOrder;
  shipmentId: string;
  label: string;
  lines: Line[];
};

// Never divide a multi-parcel order by guesswork. Each existing label
// belongs to exactly one shipment and its own confirmed FBR units.
export function shippingGroups(order: ShipmentOrder): ShippingGroup[] {
  if (
    order.source !== "bol" ||
    !order.active ||
    order.record?.inventory_status !== "applied" ||
    !order.workflow ||
    !order.linked.length
  )
    return [];
  const snapshots = new Map(order.lines.map((l) => [l.snapshot?.line_ref, l.snapshot]));
  const labels = new Set<string>();
  const allocated = new Map<string, number>();
  const result: ShippingGroup[] = [];
  for (const shipment of order.linked) {
    if (shipment.organization !== order.org || shipment.ref !== order.ref || !shipment.items.length)
      return [];
    const lines: Line[] = [];
    for (const item of shipment.items) {
      if (item.fulfilment?.method === "FBB") continue;
      const id = item.orderItemId == null ? "" : String(item.orderItemId);
      const line = snapshots.get(id);
      if (
        !id ||
        !line ||
        line.workflow_id !== order.workflow.id ||
        !Array.isArray(line.stock_recipe) ||
        !line.stock_recipe.length
      )
        return [];
      const quantity = item.quantityShipped ?? (order.linked.length === 1 ? line.units_shipped : 0);
      const total = (allocated.get(id) ?? 0) + quantity;
      if (
        !Number.isSafeInteger(quantity) ||
        quantity <= 0 ||
        total > line.units_shipped ||
        total > line.order_qty - line.cancelled_units
      )
        return [];
      allocated.set(id, total);
      lines.push({ ...line, order_qty: quantity, cancelled_units: 0 });
    }
    if (!lines.length) continue;
    if (!shipment.label || !shipment.recordId || labels.has(shipment.label)) return [];
    labels.add(shipment.label);
    result.push({ order, shipmentId: shipment.recordId, label: shipment.label, lines });
  }
  for (const line of snapshots.values())
    if (line && (allocated.get(line.line_ref ?? "") ?? 0) !== line.units_shipped) return [];
  return result;
}

// A partially shipped order must not pack units already handed to the carrier.
export function pendingPackingLines(order: Sale, lines: Line[]) {
  const local = lines.filter((line) => line.workflow_id === order.workflow?.id);
  if (order.source !== "bol" || !order.open) return local;
  return local
    .filter((line) => line.units_held > 0)
    .map((line) => ({
      ...line,
      order_qty: line.units_held,
      cancelled_units: 0,
    }));
}
