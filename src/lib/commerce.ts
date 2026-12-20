import type { Tables } from "@/integrations/supabase/types";
import {
  bolItemKey,
  bolOrderAmountCents,
  effectiveQty,
  isFbb,
  lineCommissionCents,
  unshipped,
  type BolOrderItem,
} from "./bol-order-items";
import {
  amsterdamDayStart,
  pastDeadline,
  tradingZone,
  type BolOrderRecord,
} from "./home-bol-orders";
import { marginState } from "./warehouse-study";

export type Mother = Tables<"mother_products">;
export type Offer = Tables<"mother_child_offers">;
export type Part = Tables<"mother_composite_lines">;
export type Workflow = Tables<"order_workflow">;
export type Line = Tables<"order_workflow_lines">;
export type RecordRow = Tables<"bol_readonly_records">;
export type Price = Tables<"supplier_product_prices">;
export type Channel = Tables<"channel_summary">;
const euros = new Intl.NumberFormat("nl-NL", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const countFormat = new Intl.NumberFormat("en-US");
const day = { timeZone: tradingZone, day: "numeric", month: "short", year: "numeric" } as const;
const dateOnly = new Intl.DateTimeFormat("ar-EG-u-nu-latn", day);
const dateTime = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  ...day,
  hour: "2-digit",
  minute: "2-digit",
});
export const euro = (amount: number | null | undefined) =>
  amount == null ? "غير مثبت" : euros.format(amount / 100) + " €";
export const numberLabel = (amount: number) => countFormat.format(amount);
export const localDate = (text: string | Date | null, withTime = false) => {
  if (!text) return "—";
  const value = new Date(text);
  return Number.isNaN(+value) ? "—" : (withTime ? dateTime : dateOnly).format(value);
};
export const delta = (value: number | null, previous: number | null) => {
  if (value == null || previous == null) return null;
  if (previous === 0) return value === 0 ? 0 : null;
  return Math.round(((value - previous) * 100) / Math.abs(previous));
};
export const totalKnown = (values: (number | null)[]) =>
  values.some((v) => v == null) ? null : values.reduce<number>((s, v) => s + (v ?? 0), 0);
export function groupBy<T>(rows: T[], key: (r: T) => string | null) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    if (k == null) continue;
    const list = groups.get(k) ?? [];
    list.push(row);
    groups.set(k, list);
  }
  return groups;
}
export function catalogIndex(
  mothers: Mother[],
  offers: Offer[],
  parts: Part[],
  prices: Price[] = [],
) {
  const byId = new Map(mothers.map((m) => [m.id, m]));
  const byEan = groupBy(offers, (c) => c.ean);
  const byOffer = groupBy(offers, (c) => c.bol_offer_id);
  const byMother = groupBy(offers, (c) => c.mother_id);
  const recipes = groupBy(parts, (p) => p.composite_mother_id);
  const parents = groupBy(parts, (p) => p.component_mother_id);
  const costs = groupBy(
    [...prices].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    (p) => p.mother_id,
  );
  const components = (m: Mother) => recipes.get(m.id) ?? [];
  const children = (m: Mother) => byMother.get(m.id) ?? [];
  const standard = (m: Mother | undefined) =>
    m ? Math.max(0, m.on_hand - m.reserved - m.safety_buffer) : 0;
  const quantity = (m: Mother) => {
    if (m.kind !== "composite") return standard(m);
    const lines = components(m);
    return !lines.length
      ? 0
      : Math.min(
          ...lines.map((part) => {
            const x = byId.get(part.component_mother_id);
            return x?.status === "active" ? Math.floor(standard(x) / part.qty_per_unit) : 0;
          }),
        );
  };
  const purchase = (m: Mother, at?: string | null): number | null => {
    if (m.kind === "composite") {
      const lines = components(m);
      return !lines.length
        ? null
        : totalKnown(
            lines.map((p) => {
              const item = byId.get(p.component_mother_id);
              if (!item || item.kind !== "standard") return null;
              const value = purchase(item, at);
              return value == null ? null : value * p.qty_per_unit;
            }),
          );
    }
    const history = costs.get(m.id);
    if (!history?.length || !at) return m.purchase_price_cents;
    return history.find((p) => new Date(p.created_at) <= new Date(at))?.unit_price_cents ?? null;
  };
  const margin = (m: Mother) =>
    marginState({
      id: m.id,
      name: m.name,
      sku: m.sku,
      onHand: m.on_hand,
      purchasePriceCents: purchase(m),
      basePriceCents: m.base_price_cents,
      shippingCents: m.shipping_cents,
      commissionCents: m.commission_cents,
      marginTargetBps: m.margin_target_bps,
    });
  const review = (m: Mother) =>
    m.kind === "composite"
      ? !components(m).length
      : margin(m).errors.length > 0 ||
        m.stock_pending ||
        children(m).some((c) => c.mapping_status === "PENDING");
  const reorder = (m: Mother) =>
    m.kind !== "composite" && quantity(m) > 0 && quantity(m) <= m.reorder_point;
  const items = mothers.filter((m) => m.status !== "retired");
  const keywords = (m: Mother) =>
    [
      m.name,
      m.platform_code,
      m.sku,
      ...children(m).flatMap((c) => [c.ean, c.child_sku, c.bol_name]),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  function resolve(item: BolOrderItem, org: string, channel: string) {
    const pool = item.offer?.offerId
      ? byOffer.get(item.offer.offerId)
      : byEan.get(bolItemKey(item));
    const candidates = (pool ?? []).filter(
      (o) =>
        o.organization_id === org &&
        o.channel_id === channel &&
        o.mapping_status === "CONFIRMED" &&
        (item.fulfilment?.method || item.fulfilmentMethod
          ? o.fulfillment === (isFbb(item) ? "FBB" : "FBR")
          : true),
    );
    return candidates.length === 1 ? candidates[0] : undefined;
  }
  return {
    items,
    byId,
    children,
    components,
    parents,
    quantity,
    purchase,
    review,
    reorder,
    margin,
    keywords,
    resolve,
    byEan,
    byOffer,
    byMother,
  };
}
export type Catalog = ReturnType<typeof catalogIndex>;

export type SaleLine = {
  key: string;
  mother: Mother | undefined;
  offer: Offer | undefined;
  title: string;
  code: string;
  units: number;
  cancelledUnits?: number | undefined;
  pieces: number | null;
  amount: number | null;
  profit: number | null;
  missingPurchase: boolean;
  purchase: number | null;
  shipping: number | null;
  commission: number | null;
  snapshot: Line | undefined;
  traderId: string | null;
  fulfilment: string;
};
export type Sale = {
  id: string;
  ref: string;
  org: string;
  channel: string;
  store: string;
  source: "bol" | "manual";
  at: string | null;
  stage: string;
  open: boolean;
  late: boolean;
  active: boolean;
  amount: number | null;
  profit: number | null;
  lines: SaleLine[];
  workflow?: Workflow | undefined;
  record?: RecordRow;
};
export const periodRows = (orders: Sale[], start: Date, end: Date) =>
  orders.filter((o) => o.active && o.at && new Date(o.at) >= start && new Date(o.at) < end);
export const todayRows = (orders: Sale[], date = new Date(), shift = 0) =>
  periodRows(orders, amsterdamDayStart(date, shift), amsterdamDayStart(date, shift + 1));

export function salesIndex(
  catalog: Catalog,
  channels: Channel[],
  records: RecordRow[],
  orders: Workflow[],
  lines: Line[],
  now = new Date(),
) {
  const channelIndex = new Map(channels.map((c) => [c.id, c]));
  const manualById = groupBy(lines, (l) => l.workflow_id);
  const bol: Sale[] = [];
  const seen = new Set<string>();
  const workflows = new Map(orders.filter((o) => o.channel_id).map((o) => [o.order_ref, o]));
  const snapshots = new Map(
    orders.filter((o) => o.channel_id).map((o) => [o.order_ref, manualById.get(o.id) ?? []]),
  );
  for (const row of records) {
    if (row.kind !== "order") continue;
    const id = `${row.channel_id}:${row.external_id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const raw = row.raw as BolOrderRecord["raw"];
    const at = row.occurred_at ?? raw?.orderPlacedDateTime ?? raw?.dateTimeOrderPlaced ?? null;
    const items = raw?.orderItems ?? [];
    const ch = channelIndex.get(row.channel_id);
    if (ch?.is_demo) continue;
    const stage = row.status?.toUpperCase() ?? "";
    const active = stage !== "CANCELLED" && (!items.length || items.some(effectiveQty));
    const open = active && stage === "OPEN";
    const late =
      open &&
      items.some(
        (i) =>
          unshipped(i) > 0 &&
          pastDeadline(
            i.fulfilment?.latestDeliveryDate ??
              i.latestDeliveryDate ??
              i.fulfilment?.expiryDate ??
              i.expiryDate,
            now,
          ),
      );
    // Preserve the cancelled order's catalogue identity so a return to the
    // order history by SKU still finds it. Only effective units count as sales.
    const saleLines = items
      .filter((item) => !active || effectiveQty(item) > 0)
      .map((item): SaleLine => {
        const snap = snapshots
          .get("bol:" + id)
          ?.find((s) => s.line_ref === String(item.orderItemId));
        const offer = catalog.resolve(item, row.organization_id, row.channel_id);
        const m = catalog.byId.get(snap?.mother_id ?? offer?.mother_id ?? "");
        const code = bolItemKey(item);
        const units = active ? effectiveQty(item) : 0;
        const cancelledUnits = active ? item.quantityCancelled : item.quantity;
        const pack = snap?.pieces_per_offer ?? offer?.pieces_from_mother ?? null;
        const pieces = pack == null ? null : pack * units;
        const amount = active ? bolOrderAmountCents([item]) : 0;
        const purchase = m ? catalog.purchase(m, at) : null;
        const cost = snap
          ? snap.unit_cost_cents
          : purchase != null && pack != null
            ? purchase * pack
            : null;
        const ship = snap ? snap.unit_shipping_cents : m?.shipping_cents;
        const commission = !active
          ? 0
          : lineCommissionCents(item, snap ? snap.unit_commission_cents : m?.commission_cents);
        const profit =
          amount == null || cost == null || ship == null || commission == null
            ? null
            : amount - (cost + ship) * units - commission;
        return {
          key: m?.id ?? `${row.channel_id}:${code}`,
          mother: m,
          offer,
          code,
          title: m?.name ?? item.product?.title ?? offer?.bol_name ?? (code || "منتج دون اسم"),
          units,
          cancelledUnits,
          pieces,
          amount,
          profit,
          missingPurchase: cost == null,
          purchase: cost == null ? null : cost * units,
          shipping: ship == null ? null : ship * units,
          commission,
          snapshot: snap,
          traderId: snap?.trader_id ?? m?.supplier_id ?? null,
          fulfilment: item.fulfilment?.method ?? item.fulfilmentMethod ?? offer?.fulfillment ?? "—",
        };
      });
    const amount = !active
      ? 0
      : (bolOrderAmountCents(items) ??
        (!items.some((i) => i.quantityCancelled) ? row.amount_cents : null));
    const gross = totalKnown(saleLines.map((l) => l.amount));
    const profit =
      saleLines.length && gross === amount ? totalKnown(saleLines.map((l) => l.profit)) : null;
    bol.push({
      id,
      ref: row.external_id,
      record: row,
      workflow: workflows.get("bol:" + id),
      org: row.organization_id,
      channel: row.channel_id,
      store: ch?.store_name ?? ch?.account_label ?? ch?.name ?? "bol",
      source: "bol",
      at,
      stage: !active ? "cancelled" : open ? "new" : stage.toLowerCase(),
      open,
      late,
      active,
      amount,
      profit,
      lines: saleLines,
    });
  }
  const manual = orders
    .filter((o) => !o.channel_id)
    .map((o): Sale => {
      const linked = manualById.get(o.id) ?? [];
      const active = !["cancelled", "returned"].includes(o.stage);
      const open = active && !["shipped", "delivered"].includes(o.stage);
      return {
        id: o.id,
        ref: o.order_ref,
        org: o.organization_id,
        channel: "manual",
        store: o.store_name ?? "يدوي",
        source: "manual",
        at: o.created_at,
        stage: o.stage,
        open,
        late: open && pastDeadline(o.ship_by, now),
        active,
        amount: o.amount_cents,
        profit: o.profit_cents,
        workflow: o,
        lines: linked.map((l) => {
          const m = catalog.byId.get(l.mother_id ?? "");
          return {
            key: l.mother_id ?? l.id,
            mother: m,
            offer: undefined,
            title: l.product_name,
            code: l.sku ?? "",
            units: l.order_qty,
            pieces: l.final_pieces,
            amount: l.amount_cents,
            profit:
              l.unit_cost_cents == null ||
              l.unit_shipping_cents == null ||
              l.unit_commission_cents == null
                ? null
                : l.amount_cents -
                  l.order_qty *
                    (l.unit_cost_cents + l.unit_shipping_cents + l.unit_commission_cents),
            missingPurchase: l.unit_cost_cents == null,
            purchase: l.unit_cost_cents == null ? null : l.unit_cost_cents * l.order_qty,
            shipping: l.unit_shipping_cents == null ? null : l.unit_shipping_cents * l.order_qty,
            commission:
              l.unit_commission_cents == null ? null : l.unit_commission_cents * l.order_qty,
            snapshot: l,
            traderId: l.trader_id,
            fulfilment: "FBR",
          };
        }),
      };
    });
  const all = [...bol, ...manual].sort(
    (a, b) =>
      (b.at ? Date.parse(b.at) : 0) - (a.at ? Date.parse(a.at) : 0) || a.id.localeCompare(b.id),
  );
  const useBol =
    bol.length > 0 ||
    channels.some((c) => !c.is_demo && c.provider === "bol" && c.status === "connected");
  return { all, bol, manual, primary: useBol ? bol : manual, source: useBol ? "bol" : "manual" };
}
export function bestSellers(orders: Sale[]) {
  const groups = groupBy(
    orders.filter((o) => o.active).flatMap((o) => o.lines),
    (line) => line.key,
  );
  return [...groups]
    .map(([key, lines]) => ({
      key,
      mother: lines[0]!.mother,
      name: lines[0]!.title,
      code: lines[0]!.code,
      lines,
      units: lines.reduce((s, l) => s + l.units, 0),
      pieces: totalKnown(lines.map((l) => l.pieces)),
      amount: totalKnown(lines.map((l) => l.amount)),
      profit: totalKnown(lines.map((l) => l.profit)),
    }))
    .sort(
      (a, b) =>
        b.units - a.units || (b.amount ?? 0) - (a.amount ?? 0) || a.key.localeCompare(b.key),
    );
}

export function dailySnapshot(sales: Sale[], now = new Date()) {
  const today = todayRows(sales, now),
    yesterday = todayRows(sales, now, -1);
  const open = sales.filter((o) => o.open),
    late = sales.filter((o) => o.late);
  const sum = (rows: Sale[], key: "amount" | "profit") => totalKnown(rows.map((o) => o[key]));
  const amount = sum(today, "amount"),
    profit = sum(today, "profit");
  const top = bestSellers(today).slice(0, 5);
  const topTotal = totalKnown(top.map((row) => row.amount));
  const share = amount && topTotal != null ? Math.round((topTotal * 100) / amount) : null;
  const missing = today.flatMap((o) => o.lines).filter((line) => line.missingPurchase);
  const missingPieces = totalKnown(missing.map((l) => l.pieces));
  const start = amsterdamDayStart(now).valueOf();
  const bins = Array.from({ length: Math.floor((now.valueOf() - start) / 3600000) + 1 }, () => 0);
  for (const sale of today) {
    const i = Math.floor((Date.parse(sale.at!) - start) / 3600000);
    if (i < bins.length) bins[i]! += sale.amount ?? 0;
  }
  const cumulative = [0];
  for (const n of bins) cumulative.push(cumulative[cumulative.length - 1]! + n);
  const oldest = late.reduce(
    (hours, o) =>
      Math.max(hours, o.at ? Math.floor((now.getTime() - Date.parse(o.at)) / 3600000) : 0),
    0,
  );
  return {
    today,
    open,
    late,
    amount,
    profit,
    top,
    topTotal,
    share,
    missing,
    missingPieces,
    cumulative,
    oldest,
    todayChange: delta(today.length, yesterday.length),
    revenueChange: delta(amount, sum(yesterday, "amount")),
    profitChange: delta(profit, sum(yesterday, "profit")),
  };
}

export const homeLinks = (source: string) => ({
  today: `/orders?filter=today&source=${source}`,
  open: `/orders?filter=open&source=${source}`,
  late: `/orders?filter=late&source=${source}`,
  finance: `/finance?period=today&source=${source}`,
  best: `/order-flow?section=best&period=today&source=${source}`,
  newOrder: "/order-flow?section=new",
  review: "/mothers?filter=review",
  zero: "/mothers?filter=zero",
  reorder: "/mothers?filter=reorder",
  alerts: "/mothers?filter=alerts",
  trader: (id: string) => "/traders?mother=" + encodeURIComponent(id),
  mother: (id: string) => "/mothers?item=" + encodeURIComponent(id),
});

export function unknownOrders(
  channels:
    | Pick<Channel, "status" | "organization_id" | "provider" | "is_demo" | "last_order_sync_at">[]
    | undefined,
  source: string,
  org: string,
) {
  return (
    source !== "manual" &&
    !!channels?.some(
      (c) =>
        !c.is_demo &&
        c.provider === "bol" &&
        (c.status === "connected" || c.status === "paused") &&
        !c.last_order_sync_at &&
        (!org || c.organization_id === org),
    )
  );
}
