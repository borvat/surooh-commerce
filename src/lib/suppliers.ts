import type { Tables } from "@/integrations/supabase/types";
import type { Mother, Price } from "./commerce";
import { groupBy } from "./commerce";
import { parseCsv } from "./csv";

export type Supplier = Tables<"suppliers">;
export type Bill = Tables<"supplier_invoices">;
export type Purchase = Tables<"purchase_orders">;
export type Payment = Tables<"supplier_payments">;
export type SupplyLine = {
  mother_id: string;
  unit_price_cents: number;
  quantity: number;
  shipping_type: string;
  name?: string;
};
export const supplierCode = (v: Supplier) => "TRD-" + String(v.code).padStart(3, "0");
export const supplyMethods = { pakket: "باكيت", brievenbus: "صندوق بريد" };
export const latestPrices = (prices: Price[]) =>
  [...prices].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id),
  );
export function comparison(prices: Price[], motherId: string) {
  const grouped = groupBy(
    latestPrices(prices.filter((p) => p.mother_id === motherId)),
    (p) => p.supplier_id,
  );
  return [...grouped.values()]
    .map(([first, second]) => ({
      latest: first!,
      previous: second,
      changed: !!second && second.unit_price_cents !== first!.unit_price_cents,
    }))
    .sort(
      (a, b) =>
        a.latest.unit_price_cents - b.latest.unit_price_cents ||
        a.latest.supplier_id.localeCompare(b.latest.supplier_id),
    );
}
export function supplyTotals(bills: Bill[], payments: Payment[]) {
  const purchases = bills.reduce((sum, b) => sum + b.total_cents, 0);
  const paid = payments.reduce((sum, p) => sum + p.amount_cents, 0);
  return { purchases, paid, balance: purchases - paid };
}
export const sumLines = (lines: SupplyLine[]) =>
  lines.reduce((sum, l) => sum + l.quantity * l.unit_price_cents, 0);
export function invoiceCSV(text: string, products: Pick<Mother, "sku" | "id" | "platform_code">[]) {
  const seen = new Set<string>();
  const rows = parseCsv(text);
  if (!rows.length || rows.length > 100) throw new Error("يجب أن يحتوي الملف على 1 إلى 100 بند");
  return rows.map((r, i) => {
    const key = r["sku"] || r["product"] || r["رقم الأمية"];
    const matches = products.filter((m) => key && (m.sku === key || m.platform_code === key));
    const quantity = Number(r["quantity"] ?? r["الكمية"]);
    const unit = (r["unit_price"] ?? r["سعر الشراء"] ?? "").replace(",", ".");
    const shipping_type = r["shipping_type"] || "pakket";
    if (
      matches.length !== 1 ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      !/^\d+(\.\d{1,2})?$/.test(unit) ||
      Number(unit) <= 0 ||
      !["pakket", "brievenbus"].includes(shipping_type)
    )
      throw new Error(`راجع رمز المنتج والكمية والسعر وطريقة التغليف في السطر ${i + 2}`);
    const mother_id = matches[0]!.id;
    if (seen.has(mother_id)) throw new Error("اجمع كميات الصنف نفسه في سطر واحد");
    seen.add(mother_id);
    return { mother_id, quantity, unit_price_cents: Math.round(Number(unit) * 100), shipping_type };
  });
}
export const billLines = (b: Bill) =>
  Array.isArray(b.lines)
    ? (b.lines as SupplyLine[]).filter(
        (l) => !!l && typeof l === "object" && typeof l.mother_id === "string",
      )
    : [];
export function purchaseMessage(po: Purchase, s: Supplier, m: Mother | undefined) {
  return [
    `السادة ${s.name} المحترمين،`,
    "",
    `نرجو تأكيد التوفر وموعد التسليم لطلب الشراء ${po.reference ?? ""}.`,
    `المنتج · ${m?.name ?? ""} (${m?.sku ?? ""})`,
    `الكمية · ${po.quantity}`,
    `سعر القطعة · ${po.unit_price_cents != null ? (po.unit_price_cents / 100).toFixed(2) + " EUR" : "غير مثبت"}`,
    ...(po.expected_at ? [`موعد التسليم المطلوب · ${po.expected_at}`] : []),
    "",
    "شكرًا لكم.",
  ].join("\n");
}
