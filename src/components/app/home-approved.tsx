import { dailyIncome, canReport } from "@/lib/finance-report";
import { useInspections, usePreferences } from "@/lib/commerce-queries";
import { secondaryValue } from "@/lib/report-language";
import { tone, type Tone } from "@/components/commerce/ui-tools";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Box,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  Clock3,
  Flame,
  LayoutGrid,
  Layers3,
  Package,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  ShoppingCart,
  Store,
  Timer,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useMarket, useSource } from "@/lib/commerce-queries";
import {
  dailySnapshot,
  euro,
  homeLinks,
  localDate,
  numberLabel as num,
  type Mother,
} from "@/lib/commerce";
import { tradingZone } from "@/lib/home-bol-orders";
import { useMe, usePermissions } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import {
  Btn,
  EmptyState,
  Jump,
  Modal,
  Notice,
  Pill,
  SourceHealth,
  Thumb,
} from "@/components/commerce/kit";

const shortcuts: [string, string, LucideIcon, Tone][] = [
  ["/mothers", "المنتجات", Package, "blue"],
  ["/orders", "الطلبات", ShoppingCart, "blue"],
  ["/channels", "القنوات", Share2, "violet"],
  ["/traders", "التجار", Store, "green"],
  ["/finance", "المالية والفواتير", ChartColumn, "amber"],
  ["/warehouse", "المخزون", Layers3, "teal"],
  ["/settings", "الإعدادات", Settings, "slate"],
];
const colors = ["#ed861f", "#065adb", "#06a6a6", "#11aa78", "#8546e9"];
function Trend({ value }: { value: number | null }) {
  if (value == null) return <small>لا تتوفر مقارنة</small>;
  return (
    <>
      <Pill color={value < 0 ? "red" : value > 0 ? "green" : "slate"} dot={false}>
        {value < 0 ? <ArrowDown size={15} /> : value > 0 ? <ArrowUp size={15} /> : null}
        {Math.abs(value)}%
      </Pill>
      <small>مقارنة بالأمس</small>
    </>
  );
}
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const points = values
    .map((n, i) => `${(100 * i) / (values.length - 1)},${32 - (29 * n) / max}`)
    .join(" ");
  return (
    <svg
      className="spark"
      role="img"
      aria-label="المبيعات التراكمية بالساعة"
      viewBox="0 0 100 36"
      preserveAspectRatio="none"
      direction="ltr"
    >
      <defs>
        <linearGradient id="sales-line" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#0fc78c" stopOpacity=".22" />
          <stop offset="1" stopColor="#0fc78c" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,36 ${points} 100,36`} fill="url(#sales-line)" />
      <polyline
        points={points}
        fill="none"
        stroke="#07a876"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function Metric({
  href,
  icon: Icon,
  title,
  value,
  color,
  children,
  foot,
}: {
  href?: string;
  icon: LucideIcon;
  title: string;
  value: ReactNode;
  color: Tone;
  children: ReactNode;
  foot?: ReactNode;
}) {
  const body = (
    <div style={tone(color)}>
      <div className="stat-heading">
        <span>{title}</span>
        <span className="stat-icon">
          <Icon size={22} />
        </span>
      </div>
      <strong className="daily-value">
        <bdi>{value}</bdi>
      </strong>
      <div className="daily-detail">{children}</div>
      {foot && <div className="daily-foot">{foot}</div>}
    </div>
  );
  const name = `panel metric ${color === "red" ? "late-metric" : ""}`;
  return href ? (
    <Jump href={href} className={name}>
      {body}
    </Jump>
  ) : (
    <div className={name}>{body}</div>
  );
}
function Shortcuts({ hints }: { hints: string[] }) {
  const { data: me } = useMe();
  const { routeAllowed } = usePermissions();
  const key = `home-hidden-shortcuts:${me?.id}:${me?.orgId}`;
  const [custom, setCustom] = useState(false);
  const [hidden, hide] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  function toggle(to: string) {
    const next = hidden.includes(to) ? hidden.filter((x) => x !== to) : [...hidden, to];
    hide(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* optional in private windows */
    }
  }
  return (
    <section className="stack shortcut-wrap">
      <header className="line-up">
        <h2 className="subtitle controls">
          <LayoutGrid size={21} />
          اختصارات للأقسام
        </h2>
        <Btn variant="ghost" onClick={() => setCustom(true)}>
          <Settings size={17} />
          تخصيص الاختصارات
        </Btn>
      </header>
      <div className="shortcut-grid">
        {shortcuts.map(
          ([to, name, Icon, color], i) =>
            routeAllowed(to) &&
            !hidden.includes(to) && (
              <Jump key={to} href={to} className="panel shortcut">
                <span className="stat-icon" style={tone(color)}>
                  <Icon size={26} />
                </span>
                <b>{name}</b>
                <small>{hints[i]}</small>
                <ChevronLeft size={15} />
              </Jump>
            ),
        )}
      </div>
      <Modal open={custom} close={() => setCustom(false)} title="تخصيص الاختصارات">
        {shortcuts
          .filter(([to]) => routeAllowed(to))
          .map(([to, label, Icon]) => (
            <label key={to} className="checkbox">
              <input type="checkbox" checked={!hidden.includes(to)} onChange={() => toggle(to)} />
              <Icon size={20} />
              {label}
            </label>
          ))}
        <Btn variant="primary" onClick={() => setCustom(false)}>
          تم
        </Btn>
      </Modal>
    </section>
  );
}

export function HomeApproved() {
  const { allowed, canOperate } = usePermissions();
  const market = useMarket();
  const { data: viewer } = useMe();
  const finance = allowed("المالية") && canReport(viewer?.companies);
  const inspections = useInspections(finance);
  const { current: options } = usePreferences();
  const { catalog, sales, channels } = market;
  const suppliers = useSource(
    "supplier-count",
    () => supabase.from("suppliers").select("id").order("id"),
    allowed("التجار"),
  );
  const sellerDocs = useSource(
    "seller-doc-count",
    () => supabase.from("seller_documents").select("id").order("id"),
    allowed("المالية"),
  );
  const canalDocs = useSource(
    "bol-doc-count",
    () => supabase.from("bol_readonly_records").select("id").eq("kind", "invoice").order("id"),
    allowed("المالية"),
  );
  const invoices = useSource(
    "invoice-count",
    () => supabase.from("vat_invoices").select("id").order("id"),
    allowed("المالية"),
  );
  const returns = useSource(
    "return-count",
    () => supabase.from("bol_readonly_records").select("id").eq("kind", "return").order("id"),
    allowed("الطلبات"),
  );
  const sources = [
    ...market.sources,
    inspections,
    suppliers,
    invoices,
    sellerDocs,
    canalDocs,
    returns,
  ];
  const [date, setDate] = useState(false);
  const dateRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!dateRef.current?.contains(e.target as Node)) setDate(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDate(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, []);
  const now = new Date();
  const label = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    timeZone: tradingZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
  const links = homeLinks(sales.source);
  const snap = dailySnapshot(sales.primary, now);
  const { top, open, late, today, missing, missingPieces } = snap;
  const income = dailyIncome(sales.primary, inspections.data ?? [], now);
  const { amount, profit } = income;
  const orders = allowed("الطلبات"),
    products = allowed("المنتجات");
  const visibleChannels = channels.data?.filter((c) => !c.is_demo);
  const failed =
    visibleChannels?.filter((c) => c.sync_status === "partial" || c.sync_status === "error") ?? [];
  const unread =
    sales.source === "bol" &&
    visibleChannels?.some(
      (c) =>
        c.status === "connected" &&
        !c.last_order_sync_at &&
        !sales.bol.some((o) => o.channel === c.id),
    );
  const ready = !!(
    orders &&
    channels.data &&
    market.records.data &&
    !unread &&
    (sales.source === "bol" || market.orders.data)
  );
  const stockReady = !!(products && market.mothers.data && market.offers.data && market.parts.data);
  const detailsReady = ready && market.lines.data && market.orders.data;
  const profitReady = detailsReady && stockReady && !!market.prices.data && !!inspections.data;
  const hasUnpricedLines =
    finance && detailsReady && today.some((o) => o.lines.some((l) => l.amount == null));
  const groups: {
    id: "review" | "zero" | "reorder";
    icon: LucideIcon;
    label: string;
    color: Tone;
    items: Mother[];
  }[] = [
    {
      id: "review",
      icon: TriangleAlert,
      label: "لازم مراجعة",
      color: "amber",
      items: catalog.items.filter(catalog.review),
    },
    {
      id: "zero",
      icon: Box,
      label: "صفر مخزون",
      color: "red",
      items: catalog.items.filter((m) => catalog.quantity(m) === 0 && m.kind !== "composite"),
    },
    {
      id: "reorder",
      icon: RefreshCw,
      label: "إعادة طلب قريب",
      color: "blue",
      items: catalog.items.filter(catalog.reorder),
    },
  ];
  const alertTotal = new Set(groups.flatMap((g) => g.items.map((m) => m.id))).size;
  const retailers = visibleChannels?.filter(
    (c) =>
      c.provider === "bol" &&
      (c.status === "connected" || c.status === "paused" || !!c.last_order_sync_at),
  );
  const read = (key: string) =>
    retailers?.every((c) => !!(c.sync_sources as Record<string, unknown> | null)?.[key]);
  const invoiceCount =
    canalDocs.data && sellerDocs.data && invoices.data
      ? canalDocs.data.length + sellerDocs.data.length + invoices.data.length
      : null;
  const quick = [
    stockReady ? `${num(catalog.items.length)} أمية · ${num(market.offers.data!.length)} ولد` : "—",
    ready
      ? `${num(open.length)} مفتوح · ${returns.data && (returns.data.length || read("returns")) ? num(returns.data.length) : "—"} مرتجع`
      : "—",
    visibleChannels
      ? `${visibleChannels.filter((c) => c.status === "connected").length} مربوطة من ${visibleChannels.length}`
      : "—",
    suppliers.data ? `${num(suppliers.data.length)} تاجر` : "—",
    invoiceCount != null && (invoiceCount || read("invoices"))
      ? `${num(invoiceCount)} مستند`
      : "غير مثبت",
    stockReady ? `${groups[1]!.items.length} نافد · ${groups[2]!.items.length} إعادة طلب` : "—",
    !visibleChannels
      ? "—"
      : failed.length
        ? `${failed.length} تنبيه مزامنة`
        : `${visibleChannels.length} قناة`,
  ];
  const amountLink = links.finance;
  const source = sales.source === "bol" ? "bol" : "يدوي";
  return (
    <div className="stack today">
      <div className="controls home-tools">
        {orders && canOperate && (
          <Jump href={links.newOrder} className="control primary">
            <Plus size={19} />
            إضافة طلب
          </Jump>
        )}
        <div ref={dateRef} className="date-wrap">
          <Btn aria-expanded={date} onClick={() => setDate(!date)}>
            اليوم، {label}
            <ChevronDown size={16} />
          </Btn>
          {date && (
            <div className="popover">
              <button
                type="button"
                onClick={() => {
                  setDate(false);
                  sources.filter((q) => q.isEnabled).forEach((q) => void q.refetch());
                }}
              >
                <RefreshCw size={17} />
                تحديث بيانات اليوم
              </button>
              {orders && <Jump href={links.today}>طلبات اليوم</Jump>}
              {finance && <Jump href={links.finance}>تقارير المبيعات</Jump>}
              {orders && <Jump href={links.best}>الأكثر مبيعًا</Jump>}
              <small>بتوقيت أمستردام</small>
            </div>
          )}
        </div>
      </div>
      <SourceHealth sources={sources} />
      {failed.map((c) => (
        <Notice
          color="amber"
          key={c.id}
          action={
            allowed("القنوات") ? (
              <Jump href="/channels" className="control">
                تفاصيل المزامنة
              </Jump>
            ) : null
          }
        >
          <strong>تحديث {c.store_name ?? c.name} غير مكتمل</strong>
          <p>
            {c.last_order_sync_at
              ? `آخر قراءة ناجحة للطلبات ${localDate(c.last_order_sync_at, true)}`
              : "ننتظر أول قراءة ناجحة للطلبات"}
          </p>
        </Notice>
      ))}
      {unread && !failed.length && <Notice>بانتظار اكتمال قراءة طلبات القنوات المرتبطة</Notice>}
      {orders && (
        <div className="daily-metrics">
          <Metric
            href={links.today}
            icon={ShoppingCart}
            color="blue"
            title="طلبات اليوم"
            value={ready ? num(today.length) : "—"}
            foot={
              ready && (
                <>
                  <i />
                  {today.filter((o) => o.open).length} قيد التنفيذ الآن
                </>
              )
            }
          >
            {ready && <Trend value={snap.todayChange} />}
          </Metric>
          <Metric
            href={links.open}
            icon={Timer}
            color="amber"
            title="طلبات مفتوحة"
            value={ready ? num(open.length) : "—"}
            foot={ready && `${num(sales.primary.length)} طلب ${source} بالمجموع`}
          >
            {ready && (
              <>
                <Pill color={open.length ? "amber" : "green"} dot={false}>
                  {open.length ? "بدها معالجة" : "لا طلبات مفتوحة"}
                </Pill>
                <small>{source === "bol" ? "FBR + FBB" : "طلبات يدوية"}</small>
              </>
            )}
          </Metric>
          {finance && (
            <>
              <Metric
                href={amountLink}
                icon={Layers3}
                color="teal"
                title="مبيعات اليوم"
                value={ready ? euro(amount) : "—"}
                foot={
                  ready &&
                  secondaryValue(amount, options) && (
                    <bdi title={"سعر يدوي " + options?.rate_date}>
                      {secondaryValue(amount, options)}
                    </bdi>
                  )
                }
              >
                {ready && (
                  <>
                    <Trend value={income.revenueChange} />
                    {amount != null && amount > 0 && <Spark values={snap.cumulative} />}
                  </>
                )}
              </Metric>
              <Metric
                href={amountLink}
                icon={TrendingUp}
                color="violet"
                title="ربح اليوم"
                value={profitReady ? euro(profit) : "—"}
                foot={
                  profitReady &&
                  (profit != null && amount
                    ? `هامش الربح ${Math.round((profit / amount) * 100)}%`
                    : missing.length
                      ? missingPieces
                        ? `${num(missingPieces)} قطعة بلا سعر شراء`
                        : `${missing.length} بند بلا تكلفة مثبتة`
                      : profit == null
                        ? "بيانات التكلفة غير مكتملة"
                        : income.returns.length
                          ? "تسوية مرتجعات سابقة"
                          : "لا مبيعات اليوم")
                }
              >
                {profitReady && profit != null && <Trend value={income.profitChange} />}
                {profitReady && profit == null && <Pill color="amber">يحتاج مراجعة</Pill>}
              </Metric>
            </>
          )}
          <Metric
            href={links.late}
            icon={Clock3}
            color="red"
            title="طلبات متأخرة"
            value={ready ? num(late.length) : "—"}
            foot={
              <>
                عرض الكل <ChevronLeft size={16} />
              </>
            }
          >
            {ready && (
              <>
                <Pill color={late.length ? "red" : "green"} dot={false}>
                  {late.length ? "تحتاج متابعة" : "لا تأخير"}
                </Pill>
                {late.length > 0 && <small>أقدم طلب منذ {snap.oldest} ساعة</small>}
              </>
            )}
          </Metric>
        </div>
      )}

      <div className="daily-columns">
        {orders && (
          <section className="panel best-panel">
            <header className="panel-title">
              <div>
                <Flame size={28} color="#f3881d" fill="#ffefdb" />
                <div>
                  <h2>الأكثر مبيعًا اليوم</h2>
                  <p className="muted">
                    {hasUnpricedLines
                      ? "حسب الكمية · أسعار بعض البنود غير مثبتة"
                      : "حسب الكمية المباعة"}
                  </p>
                </div>
              </div>
              <Jump href={links.best} className="text-btn controls">
                عرض الكل
                <ChevronLeft size={17} />
              </Jump>
            </header>
            {detailsReady && top.length > 0 ? (
              <>
                {top.map((row, i) => {
                  const href = row.mother
                    ? links.mother(row.mother.id)
                    : "/mothers?search=" + encodeURIComponent(row.code || row.name);
                  return (
                    <Jump key={row.key} className="best-item" href={products ? href : links.best}>
                      <span className="rank">{i + 1}</span>
                      <Thumb
                        size={57}
                        label={row.name}
                        src={row.mother?.image_url ?? row.lines[0]?.offer?.bol_image_url}
                      />
                      <div className="best-name">
                        <b title={row.name}>{row.name}</b>
                        <small>
                          <bdi>{row.mother?.platform_code ?? row.code}</bdi> ·{" "}
                          <bdi>{row.mother?.sku ?? row.lines[0]?.fulfilment}</bdi>
                        </small>
                        <div className="meter">
                          <i
                            style={{
                              width: `${(row.units * 100) / top[0]!.units}%`,
                              background: colors[i],
                            }}
                          />
                        </div>
                      </div>
                      <span className="best-qty">
                        <b>{num(row.units)}</b>
                        <small>{row.units === row.pieces ? "قطعة" : "وحدة"}</small>
                      </span>
                      {finance && <bdi>{euro(row.amount)}</bdi>}
                    </Jump>
                  );
                })}
                <Jump href={links.best} className="best-total">
                  <span>
                    {finance ? (
                      <>
                        إجمالي مبيعات أفضل {top.length} منتجات <bdi>{euro(snap.topTotal)}</bdi>
                      </>
                    ) : (
                      "عرض تقرير الكميات"
                    )}
                  </span>
                  {finance && !!amount && snap.topTotal != null && (
                    <b>{Math.round((snap.topTotal * 100) / amount)}% من مبيعات اليوم</b>
                  )}
                  <ChevronLeft size={15} />
                </Jump>
              </>
            ) : (
              <EmptyState>
                {!detailsReady
                  ? "بانتظار بيانات المبيعات"
                  : today.length
                    ? "تفاصيل المنتجات غير مكتملة"
                    : "لا مبيعات اليوم"}
              </EmptyState>
            )}
          </section>
        )}
        {products && (
          <section className="panel alerts-panel">
            <header className="panel-title">
              <div>
                <Bell size={24} color="#d6283a" />
                <h2>تنبيهات تحتاج مراجعة</h2>
              </div>
              <span className="count-bubble">{stockReady ? num(alertTotal) : "—"}</span>
            </header>
            {stockReady ? (
              groups.map(({ id, items, icon: Icon, label: heading, color }) => (
                <div key={id} style={tone(color)} className="alert-group">
                  <Jump href={links[id]} className="alert-heading">
                    <b>{num(items.length)}</b>
                    <strong>{heading}</strong>
                    <Icon size={18} />
                  </Jump>
                  {items.slice(0, id === "review" ? 3 : 2).map((m) => (
                    <div key={m.id} className="alert-row">
                      <Jump
                        href={
                          links[id] +
                          "&search=" +
                          encodeURIComponent(m.platform_code ?? m.sku ?? m.name)
                        }
                      >
                        <Thumb
                          size={34}
                          src={m.image_url ?? catalog.children(m)[0]?.bol_image_url}
                        />
                        <div>
                          <b title={m.name}>{m.name}</b>
                          <small>
                            {id === "zero"
                              ? "نفد المخزون"
                              : id === "reorder"
                                ? `متبقي ${num(catalog.quantity(m))} قطعة`
                                : m.stock_pending
                                  ? "بانتظار تأكيد المخزون"
                                  : (catalog.margin(m).errors[0] ?? "تحقق من الربط")}
                          </small>
                        </div>
                      </Jump>
                      {id !== "review" && allowed("التجار") ? (
                        <Jump href={links.trader(m.id)} className="order-now">
                          {id === "zero" ? "إعادة الطلب" : "طلب الآن"}
                        </Jump>
                      ) : (
                        <ChevronLeft size={14} />
                      )}
                    </div>
                  ))}
                </div>
              ))
            ) : (
              <EmptyState>بانتظار بيانات المخزون</EmptyState>
            )}
            {stockReady && alertTotal === 0 && <EmptyState>لا تنبيهات تحتاج مراجعة</EmptyState>}
            <Jump href={links.alerts} className="all-alerts">
              عرض جميع التنبيهات <ChevronLeft size={16} />
            </Jump>
          </section>
        )}
      </div>
      <Shortcuts hints={quick} />
    </div>
  );
}
