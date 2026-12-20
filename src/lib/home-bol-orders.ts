/**
 * Home KPIs from real bol orders (bol_readonly_records, kind='order').
 * Pure functions: no demo data, empty input = zeros. Sales fall back to
 * the raw orderItems amount when amount_cents was not yet backfilled,
 * so existing records never show a fake 0 € while items carry prices.
 *
 * "Today" is the bol (Netherlands) day, Europe/Amsterdam — not the
 * viewer's timezone. Sam views from Syria (UTC+3) while bol sells in
 * NL (UTC+1): viewer-local midnight moved late-evening NL orders into
 * the wrong day and best-sellers "scrambled" around midnight.
 * Cancelled orders never count as sales/best-sellers, duplicate
 * records of one order count once, and ranking ties break
 * deterministically so the list never shuffles between refetches.
 */
import {
  bolItemKey,
  bolLineAmountCents,
  bolOrderAmountCents,
  effectiveQty,
  type BolOrderItem,
} from "./bol-order-items";

export type BolOrderRecord = {
  channel_id?: string | null;
  organization_id?: string | null;
  external_id?: string | null;
  status: string | null;
  amount_cents: number | null;
  occurred_at: string | null;
  raw?: {
    orderId?: string;
    orderItems?: BolOrderItem[];
    orderPlacedDateTime?: string;
    dateTimeOrderPlaced?: string;
  } | null;
};

export type BolBest = { ean: string; title: string | null; quantity: number; amountCents: number };

export type BolHomeStats = {
  total: number;
  open: number;
  todayCount: number;
  yesterdayCount: number;
  todaySalesCents: number;
  yesterdaySalesCents: number;
  lateCount: number;
  oldestLateHours: number;
  bestToday: BolBest[];
  bestYesterdayTotalCents: number;
  todayItems: { ean: string; title: string | null; quantity: number; amountCents: number }[];
};

export const tradingZone = "Europe/Amsterdam";
const amsterdamClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: tradingZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
  second: "2-digit",
});
export function pastDeadline(value: string | undefined | null, now = new Date()) {
  if (!value) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    return now >= amsterdamDayStart(new Date(value + "T12:00:00Z"), 1);
  return new Date(value) < now;
}

/** Start instant of the Europe/Amsterdam calendar day containing `d`,
 * shifted by `addDays` Amsterdam days. */
export function amsterdamDayStart(d: Date, addDays = 0): Date {
  const civil = (instant: Date) => {
    const parts = amsterdamClock.formatToParts(instant);
    const field = (part: string) => Number(parts.find((p) => p.type === part)?.value);
    return Date.UTC(
      field("year"),
      field("month") - 1,
      field("day"),
      field("hour"),
      field("minute"),
      field("second"),
    );
  };
  const midnight = new Date(civil(d));
  const target = midnight.setUTCHours(0, 0, 0, 0) + addDays * 86400000;
  let guess = target;
  for (let n = 0; n < 3; n++) guess += target - civil(new Date(guess));
  return new Date(guess);
}

const recordAmount = (r: BolOrderRecord): number =>
  r.amount_cents ?? bolOrderAmountCents(r.raw?.orderItems) ?? 0;

const isCancelled = (r: BolOrderRecord) => (r.status ?? "").toUpperCase() === "CANCELLED";

/** One record per order id. The same order can arrive twice (OPEN list
 * + SHIPPED list during transition, or a stale row beside a fresh
 * one); counting both doubled its quantity/value in best-sellers.
 * Prefer the priced/detail copy, then the non-OPEN status. */
export function dedupeBolOrders(records: BolOrderRecord[]): BolOrderRecord[] {
  const byId = new Map<string, BolOrderRecord>();
  const anonymous: BolOrderRecord[] = [];
  const score = (r: BolOrderRecord) =>
    (bolOrderAmountCents(r.raw?.orderItems) != null ? 2 : 0) +
    ((r.status ?? "").toUpperCase() !== "OPEN" ? 1 : 0);
  for (const r of records) {
    const id = r.external_id ?? r.raw?.orderId;
    if (!id) {
      anonymous.push(r);
      continue;
    }
    const key = JSON.stringify([r.organization_id, r.channel_id, id]);
    const cur = byId.get(key);
    if (!cur || score(r) > score(cur)) byId.set(key, r);
  }
  return [...byId.values(), ...anonymous];
}

function bestOf(rows: BolOrderRecord[]): BolBest[] {
  const byKey = new Map<string, BolBest>();
  for (const r of rows) {
    if (isCancelled(r)) continue;
    for (const i of r.raw?.orderItems ?? []) {
      const key = bolItemKey(i);
      const qty = effectiveQty(i);
      if (!key || qty === 0) continue;
      const cur = byKey.get(key) ?? {
        ean: i.product?.ean ?? key,
        title: i.product?.title ?? null,
        quantity: 0,
        amountCents: 0,
      };
      if (!cur.title && i.product?.title) cur.title = i.product.title;
      cur.quantity += qty;
      cur.amountCents += bolLineAmountCents(i);
      byKey.set(key, cur);
    }
  }
  // Deterministic tie-break: equal quantity+value rows used to keep
  // DB page order, so ranks shuffled on every 60s refetch.
  return [...byKey.values()].sort(
    (a, b) =>
      b.quantity - a.quantity || b.amountCents - a.amountCents || a.ean.localeCompare(b.ean),
  );
}

export function bolHomeStats(recordsIn: BolOrderRecord[], now = new Date()): BolHomeStats {
  const records = dedupeBolOrders(recordsIn);
  const start = amsterdamDayStart(now);
  const yStart = amsterdamDayStart(now, -1);
  const at = (r: BolOrderRecord) => {
    const v = r.occurred_at ?? r.raw?.orderPlacedDateTime ?? r.raw?.dateTimeOrderPlaced;
    return v ? new Date(v) : null;
  };
  const inDay = (r: BolOrderRecord, from: Date, to?: Date) => {
    const t = at(r);
    return !!t && !Number.isNaN(t.getTime()) && t >= from && (!to || t < to);
  };
  const live = records.filter((r) => !isCancelled(r));
  const end = amsterdamDayStart(now, 1);
  const today = live.filter((r) => inDay(r, start, end));
  const yesterday = live.filter((r) => inDay(r, yStart, start));
  const sum = (rows: BolOrderRecord[]) => rows.reduce((s, r) => s + recordAmount(r), 0);

  const late = records.filter((r) => {
    if ((r.status ?? "").toUpperCase() !== "OPEN") return false;
    return (r.raw?.orderItems ?? []).some((i) => {
      const due =
        i.fulfilment?.latestDeliveryDate ??
        i.latestDeliveryDate ??
        i.fulfilment?.expiryDate ??
        i.expiryDate;
      return effectiveQty(i) > (i.quantityShipped ?? 0) && pastDeadline(due, now);
    });
  });
  const oldestLateHours = late.length
    ? Math.max(
        ...late.map((r) => {
          const t = at(r);
          return t ? Math.round((now.getTime() - t.getTime()) / 3_600_000) : 0;
        }),
      )
    : 0;

  const bestTodayAll = bestOf(today);
  return {
    total: live.length,
    open: records.filter((r) => (r.status ?? "").toUpperCase() === "OPEN").length,
    todayCount: today.length,
    yesterdayCount: yesterday.length,
    todaySalesCents: sum(today),
    yesterdaySalesCents: sum(yesterday),
    lateCount: late.length,
    oldestLateHours,
    bestToday: bestTodayAll.slice(0, 5),
    bestYesterdayTotalCents: bestOf(yesterday)
      .slice(0, 5)
      .reduce((s, b) => s + b.amountCents, 0),
    todayItems: bestTodayAll,
  };
}

/** Best sellers from real bol order records since `from` (report page). */
export function bolBestSince(records: BolOrderRecord[], from: Date): BolBest[] {
  const at = (r: BolOrderRecord) => {
    const v = r.occurred_at ?? r.raw?.orderPlacedDateTime ?? r.raw?.dateTimeOrderPlaced;
    return v ? new Date(v) : null;
  };
  return bestOf(
    dedupeBolOrders(records).filter((r) => {
      const t = at(r);
      return !!t && !Number.isNaN(t.getTime()) && t >= from;
    }),
  );
}
