import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  allBomLines,
  allComponents,
  listProductAttributes,
  listFamilies,
  allProducts,
  listCatalogListings,
  listChannels,
  listProductLinks,
} from "@/lib/inventory";

export function useCatalog() {
  const prods = useQuery({ queryKey: ["products-all"], queryFn: allProducts });
  const links = useQuery({ queryKey: ["product-links"], queryFn: listProductLinks });
  const listings = useQuery({ queryKey: ["catalog-listings"], queryFn: listCatalogListings });
  const chans = useQuery({ queryKey: ["channels"], queryFn: listChannels });
  const comps = useQuery({ queryKey: ["components-all"], queryFn: allComponents });
  const bom = useQuery({ queryKey: ["bom-all"], queryFn: allBomLines });
  const attrs = useQuery({ queryKey: ["product-attributes"], queryFn: listProductAttributes });
  const fams = useQuery({ queryKey: ["product-families"], queryFn: listFamilies });
  const loaded =
    prods.isSuccess &&
    links.isSuccess &&
    listings.isSuccess &&
    chans.isSuccess &&
    comps.isSuccess &&
    bom.isSuccess;
  const channels = chans.data ?? [];
  const chanLabel = (id: string) => {
    const i = channels.findIndex((c) => c.id === id);
    return channels[i]?.account_label ?? `الحساب ${i + 1}`;
  };
  const rows = (prods.data ?? []).map((p) => {
    const link = (links.data ?? []).find((l) => l.id === p.id);
    const ls = (listings.data ?? []).filter((l) => l.product_id === p.id);
    const comp = link?.stock_component_id
      ? (comps.data ?? []).find((c) => c.id === link.stock_component_id)
      : undefined;
    const contents = (bom.data ?? [])
      .filter((b) => b.product_id === p.id)
      .map((b) => {
        const owner = (links.data ?? []).find((l) => l.stock_component_id === b.component_id);
        const ownerName = (prods.data ?? []).find((x) => x.id === owner?.id)?.name;
        return {
          component_id: b.component_id,
          product_id: owner?.id ?? null,
          qty: b.quantity_required,
          name: ownerName ?? (comps.data ?? []).find((c) => c.id === b.component_id)?.name ?? "",
        };
      });
    const prices = ls
      .map((l) => l.unit_price)
      .filter((x): x is number => typeof x === "number" && x > 0);
    return {
      ...p,
      id: p.id!,
      listings: ls,
      comp,
      contents,
      isBundle: p.product_type === "BUNDLE",
      imageUrl: link?.image_url ?? null,
      familyId: (link as { family_id?: string | null } | undefined)?.family_id ?? null,
      familyName:
        (fams.data ?? []).find(
          (x) => x.id === (link as { family_id?: string | null } | undefined)?.family_id,
        )?.name ?? null,
      relationshipType: ((link as { relationship_type?: string | null } | undefined)
        ?.relationship_type ?? null) as "MULTIPACK" | "BUNDLE" | "KIT" | "SET" | null,
      relationshipStatus:
        (link as { relationship_status?: string } | undefined)?.relationship_status ?? "none",
      storedAttrs: (attrs.data ?? []).filter((a) => a.product_id === p.id),
      familyKey: (link as { family_key?: string | null } | undefined)?.family_key ?? null,
      masterReference:
        (link as { master_reference?: string | null } | undefined)?.master_reference ?? null,
      primaryListingId:
        (link as { primary_listing_id?: string | null } | undefined)?.primary_listing_id ?? null,
      price: prices.length ? Math.min(...prices) : null,
      accounts: [...new Set(ls.map((l) => l.channel_id))],
      needsReview: ls.some((l) => l.mapping_status !== "CONFIRMED"),
    };
  });
  const catalog = rows.filter((r) => r.listings.length > 0);
  const imported = channels.some((c) => c.last_product_sync_at);
  return { loaded, rows, catalog, channels, chanLabel, imported, listings: listings.data ?? [] };
}
export type CatalogRow = ReturnType<typeof useCatalog>["rows"][number];

export function useInvalidateStock() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
}
