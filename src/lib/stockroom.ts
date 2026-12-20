import type { Tables } from "@/integrations/supabase/types";
import type { Catalog, Mother, Offer } from "./commerce";
export type Place = Tables<"warehouse_locations">;
export type Warehouse = Tables<"warehouses">;
export type Count = Tables<"warehouse_counts">;
export const countNames: Record<string, string> = {
  pending: "بانتظار الاعتماد",
  applied: "تم التصحيح",
  matched: "مطابق",
  rejected: "مرفوض",
  historical: "سجل سابق",
};
export const stockStates: Record<string, string> = {
  available: "متوفر",
  low: "منخفض",
  zero: "نافد",
  pending: "قيد الجرد",
  unknown: "بانتظار التحقق",
};
export function scanMatches(products: Mother[], offers: Offer[], barcode: string) {
  const key = barcode.trim();
  if (!key) return [];
  return products
    .filter((m) => m.kind === "standard" && m.status !== "retired")
    .flatMap((m) => {
      const factors = new Set<number>();
      if ([m.internal_barcode, m.platform_code, m.sku].includes(key)) factors.add(1);
      for (const c of offers)
        if (c.organization_id === m.organization_id && c.mother_id === m.id && c.ean === key)
          factors.add(c.pieces_from_mother);
      return [...factors].map((pieces) => ({ m, pieces }));
    });
}
export const zoneOf = (p: Place) => p.zone || p.code.split(/[-./]/)[0] || "عام";
export const rackOf = (p: Place) => p.rack || p.code.split(/[-./]/).slice(0, 2).join("-");
export function stockrooms(
  catalog: Catalog,
  products: Mother[],
  locations: Place[],
  counts: Count[],
) {
  const placeIndex = new Map(locations.map((p) => [p.id, p]));
  const lastCount = new Map<string, Count>();
  for (const c of counts)
    if (c.mother_id && (!lastCount.has(c.mother_id) || c.state === "pending"))
      lastCount.set(c.mother_id, c);
  const bins = new Map<string, Mother[]>();
  const stock = products.map((m) => {
    const location = placeIndex.get(m.warehouse_location_id ?? "");
    if (location && m.on_hand > 0) {
      const group = bins.get(location.id) ?? [];
      group.push(m);
      bins.set(location.id, group);
    }
    const count = lastCount.get(m.id);
    const available = catalog.quantity(m);
    const state =
      count?.state === "pending"
        ? "pending"
        : m.stock_pending
          ? "unknown"
          : available === 0
            ? "zero"
            : available <= m.reorder_point
              ? "low"
              : "available";
    return { m, location, count, available, state };
  });
  const zones = new Map<string, Place[]>();
  for (const loc of locations) {
    const z = zoneOf(loc);
    const rows = zones.get(z) ?? [];
    rows.push(loc);
    zones.set(z, rows);
  }
  return {
    stock,
    bins,
    zones: [...zones.entries()].map(([key, places]) => ({
      key,
      places,
      occupied: places.filter((p) => bins.has(p.id)).length,
      cold: places.some((p) => p.cold),
    })),
  };
}
