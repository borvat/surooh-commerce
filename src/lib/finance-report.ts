import type { Tables } from "@/integrations/supabase/types";
import { amsterdamDayStart } from "./home-bol-orders";
import { bestSellers, delta, groupBy, totalKnown, type Sale, type SaleLine } from "./commerce";
import { filterSales, reportRange } from "./reports";
import { civilDay } from "./order-view";
export type Inspection = Tables<"return_inspections">;
export type SellerDoc = Tables<"seller_documents">;
export type ReportFilter = Parameters<typeof filterSales>[1];
export function inWindow(at: string | null, start: Date, end: Date) {
  if (!at) return false;
  const time = Date.parse(at);
  return time >= +start && time < +end;
}
function prorate(value: number | null, qty: number, total: number, previous: number) {
  if (value == null || total <= 0 || qty <= 0 || previous + qty > total) return null;
  return Math.round((value * (qty + previous)) / total) - Math.round((value * previous) / total);
}
function movements(sales: Sale[], inspections: Inspection[]) {
  const byLine = groupBy(inspections, (x) => x.workflow_line_id);
  return sales.flatMap((o) =>
    o.lines.flatMap((line) => {
      let previous = 0;
      const move = (at: string, quantity: number, restock: boolean) => ({
        key: line.key,
        at,
        order: o,
        quantity,
        refund: prorate(line.amount, quantity, line.units, previous),
        recovered: restock ? prorate(line.purchase, quantity, line.units, previous) : 0,
      });
      if (o.source === "manual" && o.stage === "returned" && o.workflow)
        return [move(o.workflow.updated_at, line.units, o.workflow.return_outcome === "restock")];
      return (byLine.get(line.snapshot?.id ?? "") ?? [])
        .filter((x) => x.organization_id === o.org)
        .sort(
          (a, b) =>
            Date.parse(a.created_at) - Date.parse(b.created_at) ||
            String(a.id).localeCompare(String(b.id)),
        )
        .map((x) => {
          const result = move(x.created_at, x.quantity, x.outcome === "restock");
          previous += x.quantity;
          return result;
        });
    }),
  );
}
type Movement = ReturnType<typeof movements>[number];
function summarize(lines: SaleLine[], moves: Movement[], missing = false) {
  const sum = (field: "purchase" | "commission" | "shipping" | "amount") =>
    missing ? null : totalKnown(lines.map((l) => l[field]));
  const purchase = sum("purchase"),
    commission = sum("commission"),
    shipping = sum("shipping");
  const expense = totalKnown([purchase, commission, shipping]);
  const refunded = totalKnown(moves.map((m) => m.refund)),
    recovered = totalKnown(moves.map((m) => m.recovered));
  return { purchase, commission, shipping, expense, refunded, recovered };
}
function profitFor(amount: number | null, stats: ReturnType<typeof summarize>) {
  if (amount == null || stats.expense == null || stats.refunded == null || stats.recovered == null)
    return null;
  return amount - stats.expense - stats.refunded + stats.recovered;
}
function stats(orders: Sale[], returns: Movement[]) {
  const lines = orders.flatMap((o) => o.lines);
  const totals = summarize(
    lines,
    returns,
    orders.some((o) => !o.lines.length),
  );
  const amount = totalKnown(orders.map((o) => o.amount));
  const profit =
    totalKnown(lines.map((l) => l.amount)) === amount ? profitFor(amount, totals) : null;
  return { amount, profit, ...totals };
}
// A cross-company order list can include stores in which this user is a
// seller only. Never enable combined finance totals from one company's role.
export function canReport(
  companies: readonly { id: string; sections: readonly string[] | null }[] | undefined,
  org = "",
) {
  const scope =
    companies?.filter((c) => (!org || c.id === org) && c.sections?.includes("الطلبات")) ?? [];
  return scope.length > 0 && scope.every((c) => c.sections?.includes("المالية"));
}

function periodLedger(all: Sale[], moves: Movement[], start: Date, end: Date) {
  const orders = all.filter(
    (o) => (o.active || o.stage === "returned") && inWindow(o.at, start, end),
  );
  const returns = moves.filter((r) => inWindow(r.at, start, end));
  return { orders, returns, ...stats(orders, returns) };
}

export function dailyIncome(sales: Sale[], inspections: Inspection[], now = new Date()) {
  const moves = movements(sales, inspections);
  const start = amsterdamDayStart(now);
  const current = periodLedger(sales, moves, start, amsterdamDayStart(now, 1));
  const prior = periodLedger(sales, moves, amsterdamDayStart(now, -1), start);
  return {
    ...current,
    profitChange: delta(current.profit, prior.profit),
    revenueChange: delta(current.amount, prior.amount),
  };
}

// Attribute a sale to its order day and a credit to the day of inspection.
// Stock that passes inspection recovers purchase cost. Disposals do not.
// Neither shipping nor marketplace fees are assumed to have been refunded.
export function financialReport(
  sales: Sale[],
  inspections: Inspection[],
  filter: ReportFilter,
  now = new Date(),
) {
  const { start, end } = reportRange(filter, now);
  const all = filterSales(sales, filter);
  const ledger = periodLedger(all, movements(all, inspections), start, end);
  const { orders, returns } = ledger;
  const perDay = groupBy(orders, (o) => civilDay(o.at!)),
    dayCredits = groupBy(returns, (r) => civilDay(r.at));
  const daily = [...new Set([...perDay.keys(), ...dayCredits.keys()])]
    .sort()
    .map((day) => ({ day, ...stats(perDay.get(day) ?? [], dayCredits.get(day) ?? []) }));
  const perStore = groupBy(orders, (o) => o.org + ":" + o.channel),
    storeCredits = groupBy(returns, (m) => m.order.org + ":" + m.order.channel);
  const channels = [...new Set([...perStore.keys(), ...storeCredits.keys()])]
    .map((key) => {
      const sales = perStore.get(key) ?? [],
        credits = storeCredits.get(key) ?? [];
      const sample = sales[0] ?? credits[0]!.order;
      return {
        key,
        org: sample.org,
        channel: sample.channel,
        store: sample.store,
        ...stats(sales, credits),
      };
    })
    .sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1));
  const groups = groupBy(returns, (r) => r.key);
  const top = bestSellers(orders.map((o) => ({ ...o, active: true })));
  const byMother = new Map(top.map((t) => [t.key, t]));
  const products = [...new Set([...byMother.keys(), ...groups.keys()])].map((key) => {
    const t = byMother.get(key),
      credits = groups.get(key) ?? [];
    const item = t?.lines[0] ?? credits[0]?.order.lines.find((l) => l.key === key);
    const totals = summarize(t?.lines ?? [], credits);
    const amount = t ? t.amount : 0;
    return {
      key,
      name: t?.name ?? item?.title ?? "—",
      code: item?.mother?.platform_code ?? item?.code ?? "",
      units: t?.units ?? 0,
      pieces: t ? t.pieces : 0,
      amount,
      ...totals,
      profit: profitFor(amount, totals),
    };
  });
  return { start, end, daily, channels, products, ...ledger };
}
export type FinancialReport = ReturnType<typeof financialReport>;
export const amountCell = (value: number | null) =>
  value == null ? "غير مثبت" : (value / 100).toFixed(2);
export function invoiceSourceTime(channel: { sync_sources: unknown }) {
  const value = (channel.sync_sources as Record<string, unknown> | null)?.["invoices"];
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}
