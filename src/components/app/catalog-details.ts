import type { CatalogRow } from "./catalog-query";
type Listing = CatalogRow["listings"][number];

export function bundleParts(product: CatalogRow, catalog: CatalogRow[]) {
  const parts = product.contents.map((c) => {
    const source = catalog.find((p) => p.id === c.product_id);
    const available = source?.comp?.available_qty ?? null;
    return {
      ...c,
      source,
      available,
      capacity: available == null ? 0 : Math.floor(Math.max(available, 0) / c.qty),
    };
  });
  const limiting = parts.length ? parts.reduce((a, b) => (b.capacity < a.capacity ? b : a)) : null;
  const total = limiting ? limiting.capacity : null;
  return { parts, limiting, total };
}

export function listingTraits(l: Listing) {
  return {
    color: l.variant_color || l.bol_colour || null,
    pack: l.variant_pack ?? l.bol_pack ?? null,
    label: l.variant_label || null,
  };
}

export function fulfilLabel(m: string | null | undefined) {
  return m === "FBB" ? "تشحنه bol.com" : "نشحن نحن";
}
