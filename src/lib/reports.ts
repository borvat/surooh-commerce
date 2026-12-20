import type { Sale } from "./commerce";
import { periodRows, totalKnown, bestSellers, groupBy } from "./commerce";
import { civilDay, periodValue } from "./order-view";
import { periodStart } from "./warehouse-study";
import { amsterdamDayStart } from "./home-bol-orders";
type Filters = {
  period: string;
  source?: string;
  org?: string;
  store?: string;
  mother?: string;
  trader?: string;
  from?: string;
  to?: string;
};
function dateEdge(day: string | undefined, offset: number, otherwise: Date) {
  if (!day || !/^\d{4}-\d\d-\d\d$/.test(day)) return otherwise;
  const check = new Date(day + "T12:00:00Z");
  return Number.isNaN(+check) ? otherwise : amsterdamDayStart(check, offset);
}
export function reportRange(filter: Filters, now: Date) {
  const period = periodValue(filter.period);
  return {
    start: dateEdge(filter.from, 0, periodStart(period, now)),
    end: dateEdge(filter.to, 1, amsterdamDayStart(now, 1)),
  };
}
export function filterSales(sales: Sale[], filter: Filters) {
  const base = sales.filter(
    (o) =>
      (!filter.source || filter.source === "all" || o.source === filter.source) &&
      (!filter.org || o.org === filter.org) &&
      (!filter.store || o.store === filter.store),
  );
  if (!filter.mother && !filter.trader) return base;
  return base.flatMap((o) => {
    const lines = o.lines.filter(
      (l) =>
        (!filter.mother || l.key === filter.mother) &&
        (!filter.trader || l.traderId === filter.trader),
    );
    return lines.length
      ? [
          {
            ...o,
            lines,
            amount: totalKnown(lines.map((l) => l.amount)),
            profit: totalKnown(lines.map((l) => l.profit)),
          },
        ]
      : [];
  });
}
export function salesReport(sales: Sale[], filter: Filters, now = new Date()) {
  const { start, end } = reportRange(filter, now);
  const all = filterSales(sales, filter);
  const orders = periodRows(all, start, end);
  const returns = all.filter(
    (o) => o.stage === "returned" && o.at && new Date(o.at) >= start && new Date(o.at) < end,
  );
  const lines = orders.flatMap((o) => o.lines);
  const expense = (key: "purchase" | "commission" | "shipping") =>
    orders.some((o) => !o.lines.length) ? null : totalKnown(lines.map((l) => l[key]));
  const purchase = expense("purchase"),
    commission = expense("commission"),
    shipping = expense("shipping");
  const returned = totalKnown(returns.map((o) => o.amount)),
    cost = totalKnown([purchase, commission, shipping]);
  const amount = totalKnown(orders.map((o) => o.amount)),
    profit = totalKnown(orders.map((o) => o.profit));
  const top = bestSellers(orders);
  const groups = groupBy(orders, (o) => civilDay(o.at!));
  const byDay = [...groups]
    .map(([day, group]) => ({
      day,
      amount: totalKnown(group.map((o) => o.amount)),
      profit: totalKnown(group.map((o) => o.profit)),
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
  return {
    start,
    end,
    orders,
    returns,
    top,
    byDay,
    amount,
    profit,
    returned,
    purchase,
    commission,
    shipping,
    cost,
  };
}
