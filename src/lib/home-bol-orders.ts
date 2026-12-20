/**
 * Home KPIs from real bol orders (bol_readonly_records, kind='order').
 * The home page previously read only order_workflow, which is empty until
 * orders enter the internal flow, so Sam's real bol orders never showed.
 * Pure functions: no demo data, empty input = zeros.
 */
export type BolOrderRecord = {
  status: string | null;
  amount_cents: number | null;
  occurred_at: string | null;
  raw?: {
    orderItems?: {
      quantity?: number;
      unitPrice?: number;
      latestDeliveryDate?: string;
      expiryDate?: string;
      product?: { ean?: string; title?: string };
      offer?: { reference?: string };
    }[];
  } | null;
};

export type BolHomeStats = {
  total: number;
  open: number;
  todayCount: number;
  yesterdayCount: number;
  todaySalesCents: number;
  yesterdaySalesCents: number;
  lateCount: number;
  oldestLateHours: number;
  bestToday: { ean: string; title: string | null; quantity: number; amountCents: number }[];
};

const dayStart = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

export function bolHomeStats(records: BolOrderRecord[], now = new Date()): BolHomeStats {
  const start = dayStart(now);
  const yStart = new Date(start);
  yStart.setDate(yStart.getDate() - 1);
  const at = (r: BolOrderRecord) => (r.occurred_at ? new Date(r.occurred_at) : null);
  const inDay = (r: BolOrderRecord, from: Date, to?: Date) => {
    const t = at(r);
    return !!t && !Number.isNaN(t.getTime()) && t >= from && (!to || t < to);
  };
  const today = records.filter((r) => inDay(r, start));
  const yesterday = records.filter((r) => inDay(r, yStart, start));
  const sum = (rows: BolOrderRecord[]) => rows.reduce((s, r) => s + (r.amount_cents ?? 0), 0);

  // Late = still OPEN past its bol delivery/expiry deadline in raw payload.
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

  const byEan = new Map<string, BolHomeStats["bestToday"][number]>();
  for (const r of today)
    for (const i of r.raw?.orderItems ?? []) {
      const ean = i.product?.ean ?? i.offer?.reference ?? "";
      if (!ean) continue;
      const qty = Math.max(1, Math.trunc(i.quantity ?? 1));
      const cur = byEan.get(ean) ?? {
        ean,
        title: i.product?.title ?? null,
        quantity: 0,
        amountCents: 0,
      };
      cur.quantity += qty;
      cur.amountCents += Math.round((i.unitPrice ?? 0) * 100) * qty;
      byEan.set(ean, cur);
    }

  return {
    total: records.length,
    open: records.filter((r) => (r.status ?? "").toUpperCase() === "OPEN").length,
    todayCount: today.length,
    yesterdayCount: yesterday.length,
    todaySalesCents: sum(today),
    yesterdaySalesCents: sum(yesterday),
    lateCount: late.length,
    oldestLateHours,
    bestToday: [...byEan.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5),
  };
}
