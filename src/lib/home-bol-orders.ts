/**
 * Home KPIs from real bol orders (bol_readonly_records, kind='order').
 * Pure functions: no demo data, empty input = zeros. Sales fall back to
 * the raw orderItems amount when amount_cents was not yet backfilled,
 * so existing records never show a fake 0 € while items carry prices.
 */
import {
  bolItemKey,
  bolLineAmountCents,
  bolOrderAmountCents,
  effectiveQty,
  type BolOrderItem,
} from "./bol-order-items";

export type BolOrderRecord = {
  status: string | null;
  amount_cents: number | null;
  occurred_at: string | null;
  raw?: {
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

const dayStart = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

const recordAmount = (r: BolOrderRecord): number =>
  r.amount_cents ?? bolOrderAmountCents(r.raw?.orderItems) ?? 0;

function bestOf(rows: BolOrderRecord[]): BolBest[] {
  const byKey = new Map<string, BolBest>();
  for (const r of rows)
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
  return [...byKey.values()].sort(
    (a, b) => b.quantity - a.quantity || b.amountCents - a.amountCents,
  );
}

export function bolHomeStats(records: BolOrderRecord[], now = new Date()): BolHomeStats {
  const start = dayStart(now);
  const yStart = new Date(start);
  yStart.setDate(yStart.getDate() - 1);
  const at = (r: BolOrderRecord) => {
    const v = r.occurred_at ?? r.raw?.orderPlacedDateTime ?? r.raw?.dateTimeOrderPlaced;
    return v ? new Date(v) : null;
  };
  const inDay = (r: BolOrderRecord, from: Date, to?: Date) => {
    const t = at(r);
    return !!t && !Number.isNaN(t.getTime()) && t >= from && (!to || t < to);
  };
  const today = records.filter((r) => inDay(r, start));
  const yesterday = records.filter((r) => inDay(r, yStart, start));
  const sum = (rows: BolOrderRecord[]) => rows.reduce((s, r) => s + recordAmount(r), 0);

  const late = records.filter((r) => {
    if ((r.status ?? "").toUpperCase() !== "OPEN") return false;
    return (r.raw?.orderItems ?? []).some((i) => {
      const due = i.latestDeliveryDate ?? i.expiryDate;
      return !!due && new Date(due) < now;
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
    total: records.length,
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
    records.filter((r) => {
      const t = at(r);
      return !!t && !Number.isNaN(t.getTime()) && t >= from;
    }),
  );
}
