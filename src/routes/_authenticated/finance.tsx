import { usePreferences } from "@/lib/commerce-queries";
import { secondaryValue, labels, reportDate } from "@/lib/report-language";
import { createFileRoute } from "@tanstack/react-router";
import {
  BadgePercent,
  Building2,
  CircleDollarSign,
  Coins,
  FileDown,
  Layers3,
  RotateCcw,
  Truck,
  Wallet,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { useMarket, useSource } from "@/lib/commerce-queries";
import { useFilters } from "@/lib/commerce-ui";
import { localDate, euro } from "@/lib/commerce";
import { financialReport, amountCell } from "@/lib/finance-report";
import { periods, civilDay } from "@/lib/order-view";
import {
  Btn,
  EmptyState,
  FileExport,
  Jump,
  Notice,
  Pages,
  Panel,
  SourceHealth,
  Stat,
} from "@/components/commerce/kit";
import { SelectFilter } from "@/components/commerce/fields";
import { usePages } from "@/components/commerce/ui-tools";
import { DailyChart, Costs, Income } from "@/components/commerce/finance/charts";
import { Invoices } from "@/components/commerce/finance/invoices";
export const Route = createFileRoute("/_authenticated/finance")({
  head: () => ({ meta: [{ title: "المالية والفواتير · سروح كومرسي" }] }),
  component: Finance,
});
function Finance() {
  const { data: me } = useMe(),
    market = useMarket(),
    f = useFilters();
  const inspections = useSource("inspections", () =>
    supabase.from("return_inspections").select("*").order("id"),
  );
  const vendors = useSource("suppliers", () =>
    supabase.from("suppliers").select("*").order("name").order("id"),
  );
  const org = f.get("org"),
    channel = f.get("channel", f.get("source")),
    period = f.get("period", "month30"),
    mother = f.get("mother"),
    from = f.get("from"),
    to = f.get("to"),
    trader = f.get("trader");
  const { current: options } = usePreferences(org);
  const text = labels(options?.language);
  const companies = me?.companies.filter((c) => c.sections?.includes("المالية")) ?? [];
  const allowed = new Set(companies.map((c) => c.id));
  const channels = (market.channels.data ?? []).filter(
    (c) => c.organization_id && allowed.has(c.organization_id) && !c.is_demo,
  );
  const rows = market.sales.all.filter(
    (o) => allowed.has(o.org) && (!channel || channel === o.channel || channel === o.source),
  );
  const report = financialReport(rows, inspections.data ?? [], {
    period,
    org,
    from,
    to,
    trader,
    mother,
  });
  const pages = usePages(report.products, f.key, 7);
  const scope = channels.filter(
    (c) =>
      c.provider === "bol" &&
      (c.status === "connected" || c.status === "paused" || !!c.last_order_sync_at) &&
      (!org || c.organization_id === org) &&
      (!channel || channel === "bol" || c.id === channel),
  );
  const unknown = scope.filter((c) => !c.last_order_sync_at);
  const partial = scope.filter(
    (c) => c.sync_status === "partial" || c.sync_status === "error" || c.status === "paused",
  );
  const sources = [...market.sources, inspections, vendors];
  const blocked = companies.some((c) => (!org || c.id === org) && !c.sections?.includes("الطلبات"));
  const valid = report.start < report.end && (!org || allowed.has(org));
  const ready = valid && !blocked && sources.every((s) => !!s.data) && !unknown.length;
  const secondary = ready ? secondaryValue(report.amount, options) : null;
  const val = (amount: number | null) => (ready ? euro(amount) : "غير مثبت");
  const range = localDate(report.start) + " – " + localDate(new Date(+report.end - 1));
  const filters = [
    ["today", periods.today],
    ["week", periods.week],
    ["month30", periods.month30],
    ["year", periods.year],
    ["days360", periods.days360],
  ] as const;
  const products = market.catalog.items.filter(
    (m) => (!org || m.organization_id === org) && allowed.has(m.organization_id),
  );
  return (
    <div className="stack finance-page">
      <SourceHealth sources={sources} />
      <div className="toolbar">
        <div className="controls">
          <div className="chips">
            {filters.map(([id, text]) => (
              <button
                key={id}
                aria-pressed={!from && !to && period === id}
                onClick={() => f.update({ period: id, from: "", to: "" })}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
        <div className="controls">
          <Btn onClick={() => document.getElementById("invoices")?.scrollIntoView()}>
            <FileDown size={16} />
            الفواتير
          </Btn>
          <FileExport
            name="sales-by-mother"
            headers={text.headers}
            rows={
              ready
                ? report.products.map((r) => [
                    r.code,
                    r.name,
                    r.units,
                    r.pieces ?? text.unknown,
                    ...[
                      r.amount,
                      r.purchase,
                      r.commission,
                      r.shipping,
                      r.refunded,
                      r.recovered,
                      r.profit,
                    ].map((n) => (n == null ? text.unknown : amountCell(n))),
                    reportDate(report.start, options?.language) +
                      " – " +
                      reportDate(new Date(+report.end - 1), options?.language),
                  ])
                : []
            }
          >
            تصدير التقرير
          </FileExport>
        </div>
      </div>
      {secondary && (
        <Notice>
          تقدير المبيعات <bdi>{secondary}</bdi> · سعر يدوي لليورو{" "}
          <bdi>
            {options?.reporting_rate} {options?.currency}
          </bdi>{" "}
          بتاريخ <bdi>{options?.rate_date}</bdi>
        </Notice>
      )}
      <div className="stats">
        <Stat
          title="إجمالي المبيعات"
          value={val(report.amount)}
          icon={CircleDollarSign}
          foot={ready ? report.orders.length + " طلب" : "بانتظار التحقق"}
        />
        <Stat
          title="صافي الربح"
          value={val(report.profit)}
          icon={Wallet}
          color={report.profit != null && report.profit < 0 ? "red" : "green"}
          foot={ready && report.profit != null ? "بعد خصم المرتجعات" : "التكاليف غير مكتملة"}
        />
        <Stat
          title="إجمالي المصاريف"
          value={val(report.expense)}
          icon={Coins}
          color="amber"
          foot="شراء وعمولات وشحن"
        />
        <Stat
          title="العمولات"
          value={val(report.commission)}
          icon={BadgePercent}
          color="violet"
          foot="على المبيعات"
        />
        <Stat
          title="تكاليف الشحن"
          value={val(report.shipping)}
          icon={Truck}
          color="blue"
          foot="وفق التكلفة المسجلة"
        />
        <Stat
          title="المرتجعات"
          value={val(report.refunded)}
          icon={RotateCcw}
          color="red"
          foot="بعد الفحص"
        />
      </div>
      <div className="filters finance-filters">
        <SelectFilter
          label="الشركة"
          value={org}
          change={(org) => f.update({ org, channel: "", source: "", trader: "", mother: "" })}
          options={companies.map((c) => [c.id, c.name])}
        />
        <SelectFilter
          label="القناة"
          value={channel}
          change={(channel) => f.update({ channel, source: "" })}
          options={[
            ["manual", "يدوي"],
            ["bol", "كل قنوات bol"],
            ...channels
              .filter((c) => c.id && (!org || c.organization_id === org))
              .map((c) => [c.id!, c.store_name || c.name || "bol"] as const),
          ]}
        />
        <SelectFilter
          label="التاجر"
          value={trader}
          change={(trader) => f.update({ trader })}
          options={(vendors.data ?? [])
            .filter((v) => allowed.has(v.organization_id) && (!org || v.organization_id === org))
            .map((v) => [v.id, v.name])}
        />
        <SelectFilter
          label="الأمية"
          value={mother}
          change={(mother) => f.update({ mother })}
          options={products.map((m) => [m.id, m.name])}
        />
        <label>
          من{" "}
          <input
            aria-label="من تاريخ"
            type="date"
            value={from || civilDay(report.start)}
            max={to || civilDay(new Date())}
            onChange={(e) => f.update({ from: e.target.value })}
          />
        </label>
        <label>
          إلى{" "}
          <input
            aria-label="إلى تاريخ"
            type="date"
            value={to || civilDay(new Date())}
            min={from}
            onChange={(e) => f.update({ to: e.target.value })}
          />
        </label>
      </div>
      {!valid && <Notice color="red">راجع الفترة المحددة والشركة.</Notice>}
      {blocked && (
        <Notice color="amber">
          يحتاج تقرير المبيعات وصولًا للطلبات ضمن جميع الشركات المحددة. تصدير الفواتير متاح حسب
          صلاحيتك.
        </Notice>
      )}
      {[...new Set([...unknown, ...partial])].map((c) => (
        <Notice key={c.id} color="amber">
          {c.store_name} ·{" "}
          {c.last_order_sync_at
            ? "آخر قراءة للطلبات " + localDate(c.last_order_sync_at, true)
            : "بانتظار قراءة الطلبات"}{" "}
          · {c.sync_error ?? (c.status === "paused" ? "المتجر موقوف" : "التقرير يحتاج مراجعة")}
        </Notice>
      ))}
      {ready && (
        <>
          <div className="split finance-pair">
            <Costs report={report} />
            <DailyChart rows={report.daily} />
          </div>
          <div className="split split-even finance-pair">
            <Income report={report} />
            <Panel title="أداء الشركات" icon={Building2} hint={range}>
              {report.channels.length ? (
                <div className="company-bars">
                  {report.channels.map((c) => (
                    <button
                      key={c.key}
                      onClick={() => f.update({ org: c.org, channel: c.channel })}
                    >
                      <span>
                        <b>{c.store}</b>
                        <small>{companies.find((x) => x.id === c.org)?.name}</small>
                      </span>
                      <i>
                        <i
                          style={{
                            width:
                              report.amount && c.amount
                                ? Math.max(0, (100 * c.amount) / report.amount) + "%"
                                : "0%",
                          }}
                        />
                      </i>
                      <b>{euro(c.amount)}</b>
                    </button>
                  ))}
                </div>
              ) : (
                <EmptyState>لا مبيعات لهذه الفترة.</EmptyState>
              )}
            </Panel>
          </div>
        </>
      )}
      <Invoices sales={rows} channel={channel} channels={channels} org={org} />
      {ready && (
        <Panel
          title="تقرير المبيعات حسب الأمية"
          icon={Layers3}
          hint={range + " · " + report.products.length + " أمية"}
        >
          {pages.visible.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {[
                        "الأمية",
                        "القطع",
                        "المبيعات",
                        "الشراء",
                        "العمولات",
                        "الشحن",
                        "المرتجعات",
                        "صافي الربح",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pages.visible.map((r) => (
                      <tr key={r.key}>
                        <td>
                          {market.catalog.byId.has(r.key) ? (
                            <Jump className="text-btn" href={"/mothers?item=" + r.key}>
                              {r.name}
                            </Jump>
                          ) : (
                            r.name
                          )}
                        </td>
                        <td>{r.pieces ?? "—"}</td>
                        <td>{euro(r.amount)}</td>
                        <td>{euro(r.purchase)}</td>
                        <td>{euro(r.commission)}</td>
                        <td>{euro(r.shipping)}</td>
                        <td>{euro(r.refunded)}</td>
                        <td className={r.profit == null ? "muted" : r.profit < 0 ? "bad" : "good"}>
                          {euro(r.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pages {...pages.controls} />
            </>
          ) : (
            <EmptyState>لا منتجات مباعة ضمن التصفية.</EmptyState>
          )}
        </Panel>
      )}
      <small className="muted">
        تُحسب المبيعات يوم الطلب والمرتجعات يوم الفحص بتوقيت أمستردام. الصالح يعيد تكلفة الشراء. هذه
        تقارير تشغيلية، والمحاسبة الضريبية ومطابقة المدفوعات مؤجّلتان.
      </small>
    </div>
  );
}
