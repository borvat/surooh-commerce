import { financialReport, type Inspection } from "./finance-report";
import type { Catalog, Mother, Offer, Sale } from "./commerce";
import { bestSellers, periodRows } from "./commerce";
import { amsterdamDayStart } from "./home-bol-orders";
import { daysOfStock } from "./warehouse-study";
export const listingStore = (c: Offer) => c.store_name || c.seller_account;
export const listingQty = (c: Offer, available: number) =>
  c.fulfillment === "FBB" ? c.lvb_stock : Math.floor(available / c.pieces_from_mother);
export const catalogFilters: Record<string, string> = {
  all: "الكل",
  active: "نشط",
  paused: "موقوف",
  zero: "صفر مخزون",
  review: "لازم مراجعة",
  red: "أحمر",
  bundle: "مجمعة",
  reorder: "إعادة طلب قريب",
  alerts: "جميع التنبيهات",
};
export function catalogView(
  catalog: Catalog,
  sales: Sale[],
  now = new Date(),
  inspections?: Inspection[],
) {
  const ledger = inspections
    ? new Map(
        financialReport(sales, inspections, { period: "month30" }, now).products.map((p) => [
          p.key,
          p,
        ]),
      )
    : null;
  const window = periodRows(sales, amsterdamDayStart(now, -29), amsterdamDayStart(now, 1));
  const performance = new Map(bestSellers(window).map((row) => [row.key, row]));
  const decorate = (m: Mother) => {
    const available = catalog.quantity(m);
    const aggregate = performance.get(m.id);
    const margin = catalog.margin(m);
    const children = catalog.children(m);
    const image = m.image_url ?? children.find((c) => c.bol_image_url)?.bol_image_url;
    const bundle = m.kind === "composite";
    const review = catalog.review(m);
    const red = !bundle && margin.state === "red" && margin.errors.length === 0;
    const zero = !bundle && available === 0;
    const reorder = catalog.reorder(m);
    const paused = m.status === "paused" || !m.active;
    const flags: Record<string, boolean> = {
      all: true,
      paused,
      zero,
      bundle,
      review,
      red,
      reorder,
      active: !paused && available > 0,
      alerts: zero || review || reorder,
    };
    const reasons = [
      ...(!bundle ? margin.errors : catalog.components(m).length ? [] : ["المكونات غير مكتملة"]),
      ...(m.stock_pending ? ["رصيد المخزون بانتظار التأكيد"] : []),
      ...(children.some((c) => c.mapping_status === "PENDING")
        ? ["عرض بانتظار الباركود أو تأكيد الربط"]
        : []),
      ...(red ? ["الهامش أدنى من الهدف"] : []),
    ];
    const sold = aggregate?.pieces ?? aggregate?.units ?? 0;
    const cover = aggregate?.pieces != null ? daysOfStock(available, sold) : null;
    return {
      m,
      available,
      children,
      margin,
      flags,
      reasons,
      image,
      aggregate,
      financials: ledger?.get(m.id),
      sold,
      cover,
      keywords: catalog.keywords(m),
    };
  };
  const rows = catalog.items.map(decorate);
  return { rows, byId: new Map(rows.map((row) => [row.m.id, row])), decorate };
}
export type Product = ReturnType<typeof catalogView>["rows"][number];
export function applyProductFilters(
  rows: Product[],
  search: string,
  filter: string,
  store: string,
  sort: string,
  org = "",
) {
  const query = search.trim().toLowerCase();
  const market = store.trim().toLowerCase();
  const result = rows.filter(
    ({ m, children, keywords, flags }) =>
      (!org || m.organization_id === org) &&
      (!filter || flags[filter]) &&
      keywords.includes(query) &&
      (!market ||
        children.some((c) =>
          [listingStore(c), c.seller_account, c.channel_id ? "bol" : "يدوي"]
            .join(" ")
            .toLowerCase()
            .includes(market),
        )),
  );
  return result.sort(
    (a, b) =>
      (sort === "most"
        ? b.sold - a.sold
        : sort === "least"
          ? a.sold - b.sold
          : sort === "oldest"
            ? a.m.created_at.localeCompare(b.m.created_at)
            : b.m.created_at.localeCompare(a.m.created_at)) || a.m.id.localeCompare(b.m.id),
  );
}
export type CatalogDialog = {
  action:
    | "create"
    | "edit"
    | "menu"
    | "status"
    | "link"
    | "pack"
    | "detach"
    | "barcode"
    | "pause"
    | "bundle"
    | "unbundle_part";
  product?: Product;
  offer?: Offer;
  part?: Mother;
};
