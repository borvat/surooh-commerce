import { Flame } from "lucide-react";
import { canReport, financialReport } from "@/lib/finance-report";
import { useInspections, useMarket } from "@/lib/commerce-queries";
import { periods, periodValue } from "@/lib/order-view";
import { salesReport } from "@/lib/reports";
import { useFilters } from "@/lib/commerce-ui";
import { useMe, usePermissions } from "@/lib/auth";
import { euro, localDate, unknownOrders } from "@/lib/commerce";
import { EmptyState, FileExport, Jump, Pages, Panel, SourceHealth, Thumb } from "../kit";
import { usePages } from "../ui-tools";
import { SelectFilter } from "../fields";
export function BestReport() {
  const market = useMarket();
  const f = useFilters();
  const { data: me } = useMe();
  const { allowed } = usePermissions();
  const period = periodValue(f.get("period")),
    source = f.get("source"),
    org = f.get("org");
  const filter = { period, source, org };
  const now = new Date();
  const out = salesReport(market.sales.all, filter, now);
  const unknown = unknownOrders(market.channels.data, source, org);
  const ready =
    market.channels.data &&
    market.orders.data &&
    market.lines.data &&
    market.records.data &&
    market.mothers.data &&
    market.offers.data;
  const finance = allowed("المالية") && canReport(me?.companies, org);
  const inspections = useInspections(finance);
  const ledger =
    finance && inspections.data && market.prices.data && market.parts.data
      ? new Map(
          financialReport(market.sales.all, inspections.data, filter, now).products.map((p) => [
            p.key,
            p.profit,
          ]),
        )
      : null;
  const page = usePages(out.top, f.key, 12);
  const headers = [
    "#",
    "المنتج",
    "رقم الأم",
    "عدد الوحدات",
    "عدد القطع",
    ...(finance ? ["المبيعات", "الربح"] : []),
  ];
  return (
    <div className="stack">
      <SourceHealth sources={[...market.sources, inspections]} />
      <div className="filters">
        <div className="chips">
          {Object.entries(periods).map(([v, label]) => (
            <button
              type="button"
              key={v}
              aria-pressed={period === v}
              onClick={() => f.update({ period: v })}
            >
              {label}
            </button>
          ))}
        </div>
        <SelectFilter
          label="القناة"
          value={source}
          change={(v) => f.update({ source: v })}
          options={[
            ["bol", "bol"],
            ["manual", "يدوي"],
          ]}
        />
        {me && me.companies.length > 1 && (
          <SelectFilter
            label="الشركة"
            value={org}
            change={(v) => f.update({ org: v })}
            options={me.companies.map((c) => [c.id, c.name])}
          />
        )}
      </div>
      {ready && unknown && !out.top.length && <EmptyState>قراءة الطلبات غير مثبتة</EmptyState>}
      {ready && (!unknown || out.top.length > 0) && (
        <Panel
          title="الأكثر مبيعًا حسب الأمية"
          icon={Flame}
          hint={`من ${localDate(out.start)} إلى ${localDate(new Date(+out.end - 1))} · بتوقيت أمستردام`}
          tools={
            <FileExport
              name="best-sellers"
              headers={headers}
              rows={out.top.map((p, i) => [
                i + 1,
                p.name,
                p.mother?.platform_code,
                p.units,
                p.pieces,
                ...(finance ? [euro(p.amount), euro(ledger?.get(p.key))] : []),
              ])}
            />
          }
        >
          {out.top.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {headers.map((v) => (
                        <th key={v}>{v}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {page.visible.map((p, i) => (
                      <tr key={p.key}>
                        <td>{page.offset + i + 1}</td>
                        <td>
                          <Jump
                            className="item-cell"
                            href={
                              p.mother
                                ? "/mothers?item=" + p.mother.id
                                : "/mothers?search=" + encodeURIComponent(p.code)
                            }
                          >
                            <Thumb
                              size={48}
                              src={p.mother?.image_url ?? p.lines[0]?.offer?.bol_image_url}
                            />
                            <div>
                              <b>{p.name}</b>
                              <div className="meter">
                                <i style={{ width: `${(p.units * 100) / out.top[0]!.units}%` }} />
                              </div>
                            </div>
                          </Jump>
                        </td>
                        <td>{p.mother?.platform_code ?? "بحاجة لربط"}</td>
                        <td>{p.units}</td>
                        <td>{p.pieces ?? "غير مثبت"}</td>
                        {finance && (
                          <>
                            <td>
                              <bdi>{euro(p.amount)}</bdi>
                            </td>
                            <td>
                              <bdi>{euro(ledger?.get(p.key))}</bdi>
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pages {...page.controls}>
                {finance && (
                  <span>
                    إجمالي المبيعات <bdi>{euro(out.amount)}</bdi>
                  </span>
                )}
              </Pages>
            </>
          ) : (
            <EmptyState>لا مبيعات لهذه الفترة</EmptyState>
          )}
        </Panel>
      )}
      <Jump href="/dashboard" className="text-btn">
        العودة إلى لوحة اليوم
      </Jump>
    </div>
  );
}
