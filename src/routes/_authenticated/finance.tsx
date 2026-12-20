import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Page, Card, Table, Empty } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { aggregateByMother, periodStart, toCsv, type SalesPeriod } from "@/lib/warehouse-study";

const db = supabase as unknown as {
  rpc: (n: string) => Promise<{ data: string | null; error: { message: string } | null }>;
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};
type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const eur = (v?: number | null) => `€${((v ?? 0) / 100).toFixed(2)}`;

export const Route = createFileRoute("/_authenticated/finance")({
  head: () => ({ meta: [{ title: "المالية وتصدير الفواتير · QNAN" }] }),
  component: FinancePage,
});

async function loadAll() {
  const { data: orgId, error } = await db.rpc("current_org_id");
  if (error) throw new Error(error.message);
  const [inv, orders, lines, mothers, traders, bolRecords] = await Promise.all([
    db
      .from("vat_invoices")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(2000),
    db.from("order_workflow").select("*").eq("organization_id", orgId).limit(2000),
    db.from("order_workflow_lines").select("*").eq("organization_id", orgId).limit(5000),
    db.from("mother_products").select("id,name,sku,platform_code").eq("organization_id", orgId),
    db.from("suppliers").select("id,name").eq("organization_id", orgId),
    // bol invoices/orders pulled read-only via the internal MCP. RLS scope
    // only (no single-org filter): general admin sees IBBO+QNAN together.
    db
      .from("bol_readonly_records")
      .select("kind,external_id,status,amount_cents,occurred_at,raw,synced_at")
      .in("kind", ["invoice", "order"])
      .order("occurred_at", { ascending: false })
      .limit(2000),
  ]);
  return {
    invoices: (inv.data ?? []) as Row[],
    orders: (orders.data ?? []) as Row[],
    lines: (lines.data ?? []) as Row[],
    mothers: (mothers.data ?? []) as Row[],
    traders: (traders.data ?? []) as Row[],
    bolInvoices: ((bolRecords.data ?? []) as Row[]).filter((r) => r.kind === "invoice"),
    bolOrders: ((bolRecords.data ?? []) as Row[]).filter((r) => r.kind === "order"),
  };
}

function download(name: string, csv: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
}

function FinancePage() {
  const q = useQuery({ queryKey: ["finance-study"], queryFn: loadAll });
  const [period, setPeriod] = useState<SalesPeriod>("month30");
  const [channel, setChannel] = useState("all");
  const [trader, setTrader] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const d = q.data;
  const orders = useMemo(() => d?.orders ?? [], [d]);
  const lines = useMemo(() => d?.lines ?? [], [d]);
  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const start = from ? new Date(from) : periodStart(period);
  const end = to ? new Date(to) : new Date();
  const reportLines = lines.filter((l) => {
    const o = orderById.get(l.workflow_id);
    const when = new Date(l.created_at);
    return (
      when >= start &&
      when <= end &&
      (channel === "all" || (o?.store_name ?? o?.channel) === channel) &&
      (trader === "all" || l.trader_id === trader)
    );
  });
  const report = aggregateByMother(
    reportLines.map((l) => ({
      motherId: l.mother_id ?? l.product_name,
      quantity: l.final_pieces ?? l.order_qty * l.pieces_per_offer,
      amountCents: l.amount_cents,
    })),
  );
  const channels = [...new Set(orders.map((o) => o.store_name ?? o.channel).filter(Boolean))];
  const bolSales = (d?.bolOrders ?? []).reduce((s, o) => s + (o.amount_cents ?? 0), 0);
  const sales =
    orders.filter((o) => o.stage !== "cancelled").reduce((s, o) => s + (o.amount_cents ?? 0), 0) ||
    bolSales;
  const profit = orders.reduce((s, o) => s + (o.profit_cents ?? 0), 0);

  if (q.isLoading) return <Page title="المالية">جارٍ التحميل…</Page>;
  return (
    <Page
      title="المالية وتصدير الفواتير"
      intro="تصدير فواتير وتقارير مبيعات فقط — لا مطابقة مدفوعات ولا BTW ولا محاسبة. فواتير كل شركة لحالها."
    >
      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <Card>
          مبيعات
          <br />
          <b>{eur(sales)}</b>
        </Card>
        <Card>
          ربح مسجل
          <br />
          <b>{eur(profit)}</b>
        </Card>
        <Card>
          فواتير صادرة
          <br />
          <b>{d?.invoices.length ?? 0}</b>
        </Card>
        <Card>
          فواتير bol
          <br />
          <b>{d?.bolInvoices.length ?? 0}</b>
        </Card>
        <Card>
          طلبات
          <br />
          <b>{orders.length || (d?.bolOrders.length ?? 0)}</b>
        </Card>
      </div>
      <Card className="mb-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">فواتير bol (قراءة فقط من bol)</h2>
          <Button
            variant="outline"
            onClick={() =>
              download(
                "bol-invoices.csv",
                toCsv(
                  ["invoice_id", "type", "amount_eur", "issue_date"],
                  (d?.bolInvoices ?? []).map((i) => [
                    i.external_id,
                    i.status ?? "",
                    ((i.amount_cents ?? 0) / 100).toFixed(2),
                    String(i.occurred_at ?? "").slice(0, 10),
                  ]),
                ),
              )
            }
          >
            تصدير فواتير bol CSV
          </Button>
        </div>
        <Table head={["رقم فاتورة bol", "النوع", "المبلغ", "تاريخ الإصدار", "آخر مزامنة"]}>
          {(d?.bolInvoices ?? []).length === 0 && (
            <Empty cols={5} text="لا فواتير bol مسحوبة بعد — المزامنة تسحب آخر 6 أشهر كل دقيقة" />
          )}
          {(d?.bolInvoices ?? []).map((i) => (
            <tr key={i.external_id}>
              <td className="px-4 py-3" dir="ltr">
                {i.external_id}
              </td>
              <td className="px-4 py-3">{i.status ?? "—"}</td>
              <td className="px-4 py-3">{eur(i.amount_cents)}</td>
              <td className="px-4 py-3 text-xs">{String(i.occurred_at ?? "").slice(0, 10)}</td>
              <td className="px-4 py-3 text-xs">{String(i.synced_at ?? "").slice(0, 16)}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card className="mb-4">
        <div className="mb-3 flex flex-wrap gap-2">
          <h2 className="font-semibold">تقرير مبيعات محدد المدة لكل قناة / تاجر</h2>
          {(
            [
              ["today", "اليوم"],
              ["week", "أسبوع"],
              ["month30", "30 يوم"],
              ["year", "هذا العام"],
              ["days360", "360 يوم"],
            ] as [SalesPeriod, string][]
          ).map(([k, l]) => (
            <Button
              key={k}
              size="sm"
              variant={period === k ? "default" : "outline"}
              onClick={() => setPeriod(k)}
            >
              {l}
            </Button>
          ))}
          <Input
            type="date"
            className="max-w-40"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <Input
            type="date"
            className="max-w-40"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <select
            className="rounded-md border px-2"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          >
            <option value="all">كل القنوات</option>
            {channels.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            className="rounded-md border px-2"
            value={trader}
            onChange={(e) => setTrader(e.target.value)}
          >
            <option value="all">كل التجار</option>
            {(d?.traders ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            onClick={() =>
              download(
                "sales-report.csv",
                toCsv(
                  ["platform_code", "mother", "quantity", "amount_eur"],
                  report.map((r) => {
                    const m = (d?.mothers ?? []).find((x) => x.id === r.motherId);
                    return [
                      m?.platform_code ?? "",
                      m?.name ?? r.motherId,
                      r.quantity,
                      (r.amountCents / 100).toFixed(2),
                    ];
                  }),
                ),
              )
            }
          >
            تصدير التقرير
          </Button>
        </div>
        <Table head={["الأمية", "رقم المنصة", "الكمية (مجمعة من الأمية)", "المبلغ"]}>
          {report.length === 0 && <Empty cols={4} text="لا مبيعات بهذه المدة/القناة" />}
          {report.map((r) => {
            const m = (d?.mothers ?? []).find((x) => x.id === r.motherId);
            return (
              <tr key={r.motherId}>
                <td className="px-4 py-3">{m?.name ?? r.motherId}</td>
                <td className="px-4 py-3" dir="ltr">
                  {m?.platform_code ?? "—"}
                </td>
                <td className="px-4 py-3 font-semibold">{r.quantity}</td>
                <td className="px-4 py-3">{eur(r.amountCents)}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">الفواتير الصادرة</h2>
          <Button
            variant="outline"
            onClick={() =>
              download(
                "invoices.csv",
                toCsv(
                  [
                    "number",
                    "seller_account",
                    "country",
                    "net_eur",
                    "vat_eur",
                    "gross_eur",
                    "created_at",
                  ],
                  (d?.invoices ?? []).map((i) => [
                    i.number,
                    i.seller_account,
                    i.country,
                    (i.net_cents / 100).toFixed(2),
                    (i.vat_cents / 100).toFixed(2),
                    (i.gross_cents / 100).toFixed(2),
                    i.created_at,
                  ]),
                ),
              )
            }
          >
            تصدير فواتير CSV
          </Button>
        </div>
        <Table head={["رقم", "حساب/شركة", "بلد", "صافي", "ضريبة", "إجمالي", "تاريخ"]}>
          {(d?.invoices ?? []).length === 0 && <Empty cols={7} text="لا فواتير صادرة بعد" />}
          {(d?.invoices ?? []).map((i) => (
            <tr key={i.id}>
              <td className="px-4 py-3">{i.number}</td>
              <td className="px-4 py-3">{i.seller_account}</td>
              <td className="px-4 py-3">{i.country}</td>
              <td className="px-4 py-3">{eur(i.net_cents)}</td>
              <td className="px-4 py-3">{eur(i.vat_cents)}</td>
              <td className="px-4 py-3">{eur(i.gross_cents)}</td>
              <td className="px-4 py-3 text-xs">{String(i.created_at).slice(0, 10)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </Page>
  );
}
