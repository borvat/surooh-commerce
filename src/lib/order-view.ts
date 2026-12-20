import { retailCustomerName } from "./bol-order-items";
import { deliveredEvent } from "./bol-records";
import type { Line, RecordRow, Sale } from "./commerce";
import { groupBy } from "./commerce";
import { tradingZone } from "./home-bol-orders";
import { ORDER_STAGES, periodStart, type SalesPeriod } from "./warehouse-study";
export const stages: Record<string, string> = {
  ...Object.fromEntries(ORDER_STAGES.map((s) => [s.key, s.label])),
  new: "جديد",
  confirmed: "تم تأكيد الطلب",
  awaiting_shipment: "انتظار الشحن",
  cancelled: "ملغي",
  shipped: "تم الشحن",
};
export const periods: Record<SalesPeriod, string> = {
  today: "اليوم",
  week: "آخر أسبوع",
  month30: "آخر 30 يومًا",
  year: "هذا العام",
  days360: "آخر 360 يومًا",
};
export const packageTypes: Record<string, string> = {
  pakket: "باكيت",
  brievenbus: "صندوق بريد هولندا",
};
export function periodValue(value: string, defaultPeriod: SalesPeriod = "today"): SalesPeriod {
  return Object.hasOwn(periods, value) ? (value as SalesPeriod) : defaultPeriod;
}
const businessDay = new Intl.DateTimeFormat("sv-SE", { timeZone: tradingZone });
export const civilDay = (at: string | Date) => {
  const d = new Date(at);
  return Number.isNaN(+d) ? "" : businessDay.format(d);
};
export function dateWindow(value: string, now = new Date()) {
  const key = periodValue(value);
  return { start: periodStart(key, now), end: now };
}
type Shipment = {
  orderId?: string;
  order?: { orderId?: string };
  transport?: {
    trackAndTrace?: string;
    transporterCode?: string;
    shippingLabelId?: string;
    transportEvents?: { eventCode?: string }[];
  };
  shipmentItems?: {
    orderId?: string;
    orderItemId?: string;
    quantityShipped?: number;
    fulfilment?: { method?: string };
  }[];
  shipmentReference?: string;
  shipmentId?: string;
  status?: string;
};
export function shipmentView(row: RecordRow) {
  const data = row.raw as Shipment | null;
  return {
    recordId: row.id,
    organization: row.organization_id,
    items: data?.shipmentItems ?? [],
    ref: data?.orderId ?? data?.order?.orderId ?? data?.shipmentItems?.[0]?.orderId ?? null,
    tracking: data?.transport?.trackAndTrace ?? null,
    carrier: data?.transport?.transporterCode ?? null,
    reference: data?.shipmentReference ?? null,
    label: data?.transport?.shippingLabelId ?? null,
    delivered:
      data?.status?.toUpperCase() === "DELIVERED" ||
      !!data?.transport?.transportEvents?.some((event) => deliveredEvent(event.eventCode)),
  };
}
type ReturnItem = {
  rmaId?: string;
  returnItemId?: string;
  orderId?: string;
  ean?: string;
  product?: { title?: string; ean?: string };
  quantity?: number;
  expectedQuantity?: number;
  title?: string;
  fulfilmentMethod?: string;
  returnReason?: { mainReason?: string };
};
type RawReturn = { orderId?: string; fulfilmentMethod?: string; returnItems?: ReturnItem[] };
export function returnView(row: RecordRow) {
  const data = row.raw as RawReturn | null;
  return (data?.returnItems ?? []).map((r) => ({
    key: r.rmaId ?? r.returnItemId ?? "",
    ref: r.orderId ?? data?.orderId ?? null,
    code: r.ean ?? r.product?.ean ?? "",
    title: r.product?.title ?? r.title ?? "",
    reason: r.returnReason?.mainReason ?? "",
    method: r.fulfilmentMethod ?? data?.fulfilmentMethod,
    qty: r.expectedQuantity ?? r.quantity ?? null,
    record: row,
  }));
}
export function attachShipping(orders: Sale[], shipments: RecordRow[]) {
  const index = groupBy(shipments, (r) => {
    const ref = shipmentView(r).ref;
    return ref == null ? null : r.channel_id + ":" + ref;
  });
  return orders.map((o) => {
    const linked = (index.get(o.id) ?? [])
      .filter((row) => row.organization_id === o.org)
      .map(shipmentView);
    const tracking = linked.find((s) => s.tracking)?.tracking ?? o.workflow?.tracking_code;
    const delivered =
      linked.length > 0 && linked.every((s) => s.delivered) && o.stage === "shipped";
    const customer = o.workflow?.customer_name ?? retailCustomerName(o.record?.raw);
    return { ...o, customer, tracking, linked, stage: delivered ? "delivered" : o.stage };
  });
}
export type ShipmentOrder = ReturnType<typeof attachShipping>[number];
export function orderMatches(o: Sale, filter: string, now = new Date()) {
  switch (filter) {
    case "all":
    case "":
      return true;
    case "open":
      return o.open;
    case "today":
      return o.active && !!o.at && civilDay(o.at) === civilDay(now);
    case "late":
      return o.late;
    case "review":
      return o.record?.inventory_status === "review";
    case "closed":
      return !o.active;
    case "packing":
      return o.stage === "confirmed" && !!o.workflow?.label_source;
    default:
      return o.stage === filter;
  }
}
export function orderFilter(
  orders: ShipmentOrder[],
  filters: {
    source?: string;
    stage?: string;
    store?: string;
    day?: string;
    query?: string;
    sort?: string;
    org?: string;
  },
  now = new Date(),
) {
  const query = filters.query?.trim().toLowerCase();
  const items = orders.filter(
    (o) =>
      (!filters.org || o.org === filters.org) &&
      (!filters.source || filters.source === "all" || o.source === filters.source) &&
      (!filters.day || (o.at && civilDay(o.at) === filters.day)) &&
      (!filters.store || o.store === filters.store) &&
      orderMatches(o, filters.stage ?? "", now) &&
      (!query ||
        [
          o.ref,
          o.store,
          o.tracking,
          o.customer,
          ...o.linked.map((s) => s.tracking),
          ...o.lines.flatMap((l) => [
            l.title,
            l.code,
            l.mother?.sku,
            l.offer?.child_sku,
            l.mother?.platform_code,
          ]),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query)),
  );
  if (filters.sort === "first") items.reverse();
  if (filters.sort === "value") items.sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1));
  return items;
}
type Part = {
  id: string;
  name: string;
  image: string | null;
  sku: string;
  location: string | null;
  color: string | null;
  size: string | null;
  pieces: number;
};
export function packRows(lines: Line[]) {
  const parts = lines.flatMap((l) => {
    const qty = l.order_qty - l.cancelled_units;
    if (qty <= 0) return [];
    if (!Array.isArray(l.stock_recipe))
      return [
        {
          id: l.mother_id ?? l.id,
          name: l.product_name,
          sku: l.sku ?? "—",
          location: l.warehouse_location,
          image: l.image_url,
          color: l.color,
          size: l.size_label,
          pieces: l.final_pieces ?? qty * l.pieces_per_offer,
        },
      ];
    return (l.stock_recipe as Part[]).map((r) => ({ ...r, pieces: r.pieces * qty }));
  });
  const combined = groupBy(parts, (p) =>
    JSON.stringify([p.id, p.sku, p.color, p.size, p.location]),
  );
  return [...combined.values()].map((g) => ({
    ...g[0]!,
    pieces: g.reduce((s, p) => s + p.pieces, 0),
  }));
}
export type Task =
  | "preparing"
  | "confirmed"
  | "awaiting_shipment"
  | "shipped"
  | "delivered"
  | "returned"
  | "cancelled"
  | "print"
  | "tracking"
  | "local_label"
  | "retry";
export const taskLabels: Record<Task, string> = {
  preparing: "بدء التجهيز",
  confirmed: "تأكيد الطلبات",
  awaiting_shipment: "تجميع وطباعة",
  shipped: "تأكيد الشحن",
  delivered: "تأكيد التسليم",
  returned: "فحص المرتجع",
  cancelled: "إلغاء الطلب",
  print: "إعادة الطباعة",
  tracking: "تعديل كود الشحن",
  local_label: "تجهيز ورقة داخلية",
  retry: "إعادة مطابقة المخزون",
};
export function possibleTasks(order: Sale): Task[] {
  if (order.source === "bol") {
    if (order.record?.inventory_status === "review") return ["retry"];
    if (order.open && order.workflow && order.lines.some((l) => l.snapshot?.units_held))
      return order.workflow.package_type ? ["print"] : ["local_label"];
    if (
      order.active &&
      order.workflow?.package_type &&
      ["shipped", "delivered"].includes(order.stage)
    )
      return ["print"];
    return [];
  }
  switch (order.stage) {
    case "new":
      return ["preparing", "confirmed", "cancelled"];
    case "preparing":
      return ["confirmed", "cancelled"];
    case "confirmed":
      return ["awaiting_shipment", "print", "cancelled"];
    case "awaiting_shipment":
      return ["shipped", "print", "tracking", "cancelled"];
    case "shipped":
      return ["delivered", "tracking", "returned", "print"];
    case "delivered":
      return ["returned", "print"];
    default:
      return [];
  }
}
