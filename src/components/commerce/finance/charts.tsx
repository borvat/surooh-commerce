import { useState } from "react";
import { euro } from "@/lib/commerce";
import { type FinancialReport } from "@/lib/finance-report";
import { EmptyState, Panel } from "../kit";
const palette = ["#045ad5", "#fc8f17", "#7949cc", "#13a589", "#9daec6"];
type Point = FinancialReport["daily"][number];
function path(points: Point[], x: (i: number) => number, y: (v: number) => number) {
  let pen = false;
  return points
    .map((p, i) => {
      if (p.amount == null) {
        pen = false;
        return "";
      }
      const op = pen ? "L" : "M";
      pen = true;
      return op + x(i) + " " + y(p.amount);
    })
    .join(" ");
}
export function DailyChart({ rows }: { rows: Point[] }) {
  const [active, focus] = useState<number>();
  const current = rows[active ?? rows.length - 1];
  const values = rows.flatMap((r) => [r.amount, r.profit]).filter((v): v is number => v != null);
  const hi = Math.max(100, ...values),
    lo = Math.min(0, ...values),
    h = 176;
  const y = (v: number) => 12 + ((hi - v) * h) / (hi - lo);
  const step = 430 / Math.max(1, rows.length),
    x = (i: number) => i * step + step / 2 + 57;
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round(hi - ((hi - lo) * i) / 4));
  return (
    <Panel
      title="المبيعات مقابل الربح والخسارة"
      tools={
        <div className="line-up">
          <span className="keyline">المبيعات</span>
          <span className="keybar">الربح</span>
        </div>
      }
    >
      {!values.length ? (
        <EmptyState>لا توجد نتائج مثبتة لهذه المدة.</EmptyState>
      ) : (
        <div className="day-chart">
          <svg
            viewBox="0 0 492 223"
            role="img"
            aria-label="المبيعات والأرباح بالأيام"
            direction="ltr"
          >
            {ticks.map((v) => (
              <g key={v}>
                <text x={48} y={y(v) + 4} fontSize={12} textAnchor="end" fill="#62758e">
                  {(v / 100).toLocaleString("en", {
                    notation: "compact",
                    maximumFractionDigits: 1,
                  })}
                </text>
                <line x1={55} x2={489} y1={y(v)} y2={y(v)} stroke="#e0e7f1" strokeDasharray="3 3" />
              </g>
            ))}
            <line x1={56} x2={489} y1={y(0)} y2={y(0)} stroke="#bbc9dc" />
            {rows.map((r, i) => (
              <g key={r.day} onClick={() => focus(i)} onMouseEnter={() => focus(i)}>
                {r.profit != null && (
                  <rect
                    x={x(i) - Math.min(17, step * 0.35)}
                    y={y(Math.max(0, r.profit))}
                    width={Math.min(34, step * 0.7)}
                    height={Math.abs(y(r.profit) - y(0))}
                    fill={r.profit < 0 ? "#f07e82" : i === active ? "#0b60db" : "#8bb8ff"}
                  />
                )}
                {r.amount != null && (
                  <circle
                    cx={x(i)}
                    cy={y(r.amount)}
                    r={i === active ? 4 : rows.length < 30 ? 2.8 : 0}
                    fill="#059568"
                  />
                )}
                <rect x={x(i) - step / 2} y={5} width={step} height={190} fill="transparent">
                  <title>{r.day + " · " + euro(r.amount) + " / " + euro(r.profit)}</title>
                </rect>
                {i % Math.ceil(rows.length / 6) === 0 && (
                  <text x={x(i)} y={211} textAnchor="middle" fill="#526682" fontSize="12">
                    {r.day.slice(5).replace("-", "/")}
                  </text>
                )}
              </g>
            ))}
            <path
              d={path(rows, x, y)}
              stroke="#0fa478"
              strokeWidth="2.4"
              fill="none"
              pointerEvents="none"
            />
          </svg>
          {current && (
            <div className="toolbar">
              <input
                aria-label="يوم الرسم"
                dir="ltr"
                type="range"
                min={0}
                max={rows.length - 1}
                value={active ?? rows.length - 1}
                onChange={(e) => focus(Number(e.target.value))}
              />
              <bdi>{current.day}</bdi>
              <span className="good">{euro(current.amount)}</span>
              <span className={current.profit != null && current.profit < 0 ? "bad" : "emph"}>
                {euro(current.profit)}
              </span>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
export function Costs({ report: r }: { report: FinancialReport }) {
  const parts = [
    ["شراء المنتجات", r.purchase],
    ["العمولات", r.commission],
    ["تكاليف الشحن", r.shipping],
    ["المبالغ المرتجعة", r.refunded],
  ] as const;
  const sum = parts.reduce((s, [, v]) => s + (v ?? 0), 0);
  let fraction = 0;
  const segments = parts
    .map(([, v], i) => {
      const a = fraction;
      fraction += (100 * (v ?? 0)) / sum;
      return palette[i] + " " + a + "% " + fraction + "%";
    })
    .join(",");
  const incomplete = parts.some(([, v]) => v == null);
  return (
    <Panel
      title="توزيع المصاريف"
      hint={incomplete ? "القيم المثبتة فقط" : "تكاليف البيع والمبالغ المرتجعة"}
    >
      <div className="cost-chart">
        <div
          className="cost-ring"
          style={{ background: sum > 0 ? `conic-gradient(${segments})` : "var(--line)" }}
        >
          <div>
            <b>{sum || !incomplete ? euro(sum) : "غير مثبت"}</b>
            <small>{incomplete ? "المجموع المثبت" : "المجموع"}</small>
          </div>
        </div>
        <div>
          {parts.map(([k, v], i) => (
            <div className="toolbar" key={k}>
              <span>
                <i style={{ background: palette[i] }} />
                {k}
              </span>
              <b>{euro(v)}</b>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}
export function Income({ report: r }: { report: FinancialReport }) {
  const lines = [
    ["إجمالي المبيعات", r.amount],
    ["تكلفة الشراء", r.purchase],
    ["العمولات", r.commission],
    ["الشحن", r.shipping],
    ["المبالغ المرتجعة", r.refunded],
    ["تكلفة البضاعة المستردة", r.recovered],
  ] as const;
  return (
    <Panel title="ملخص الربح والخسارة" className="profit-list">
      {lines.map(([k, v], i) => (
        <div key={k} className="toolbar">
          <span>{k}</span>
          <b>{euro(v == null ? null : i > 0 && i < 5 ? -v : v)}</b>
        </div>
      ))}
      <div className={"toolbar " + (r.profit == null ? "muted" : r.profit < 0 ? "bad" : "good")}>
        <strong>صافي الربح</strong>
        {r.profit != null && !!r.amount && (
          <span>هامش {((100 * r.profit) / r.amount).toFixed(1)}%</span>
        )}
        <strong>{euro(r.profit)}</strong>
      </div>
    </Panel>
  );
}
