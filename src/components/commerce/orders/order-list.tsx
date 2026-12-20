import { useState } from "react";
import {
  Ban,
  Box,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Eye,
  FileText,
  Package,
  Plus,
  Printer,
  ShieldCheck,
  ShoppingCart,
  Truck,
} from "lucide-react";
import { useMarket, useSource } from "@/lib/commerce-queries";
import {
  euro,
  localDate,
  numberLabel as num,
  totalKnown,
  type Sale,
  unknownOrders,
} from "@/lib/commerce";
import { distinct, pickAll, useFilters } from "@/lib/commerce-ui";
import {
  orderMatches,
  orderFilter,
  attachShipping,
  packageTypes,
  stages,
  type ShipmentOrder,
} from "@/lib/order-view";
import { useMe, usePermissions } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import {
  Btn,
  EmptyState,
  FileExport,
  IconBtn,
  Jump,
  Notice,
  Pages,
  Panel,
  Pill,
  SourceHealth,
  Stat,
  Thumb,
} from "../kit";
import { SearchBox } from "../kit";
import { type Tone, usePages } from "../ui-tools";
import { SelectFilter } from "../fields";
import { shippingGroups } from "@/lib/shipping-print";
import { OrderActions, OrderTracking } from "./order-actions";
import { RetailRecords } from "./retail-records";
import { LegacyOrders } from "./legacy-orders";
const statusColors: Record<string, Tone> = {
  new: "green",
  preparing: "amber",
  confirmed: "violet",
  awaiting_shipment: "teal",
  shipped: "blue",
  delivered: "green",
  cancelled: "red",
  returned: "red",
};
const filters: Record<string, string> = {
  all: "الكل",
  ...stages,
  open: "طلبات مفتوحة",
  today: "طلبات اليوم",
  late: "طلبات متأخرة",
  packing: "تأكيد الطلبات",
  closed: "ملغي أو مرتجع",
  review: "مراجعة المخزون",
};
const labels: Record<string, string> = {
  applied: "تطابق مع دفتر المخزون",
  review: "مطابقة المخزون تحتاج مراجعة",
  archived: "طلب سابق للرصيد الافتتاحي",
  external: "تجهيز المنصة FBB",
  cancelled: "أُلغي الحجز",
};
function OrderStatus({ order }: { order: Sale }) {
  return (
    <div className="status-list">
      <Pill color={statusColors[order.stage] ?? "slate"}>{stages[order.stage] ?? "غير محدد"}</Pill>
      {order.late && <Pill color="red">متأخر</Pill>}
      {order.record?.inventory_status === "review" && <Pill color="amber">مراجعة</Pill>}
    </div>
  );
}
function OrderDetails({
  order,
  lines,
}: {
  order: ShipmentOrder;
  lines: NonNullable<ReturnType<typeof useMarket>["lines"]["data"]>;
}) {
  const f = useFilters();
  const { allowed } = usePermissions();
  const o = order.workflow;
  const record = order.record;
  return (
    <Panel
      title={
        <>
          طلب <bdi>{order.ref}</bdi>
        </>
      }
      icon={ShoppingCart}
      hint={order.store}
      tools={
        <>
          <OrderStatus order={order} />
          <Jump href={f.href({ item: "" })} className="control">
            العودة إلى الطلبات
          </Jump>
        </>
      }
    >
      <div className="stack pad">
        <div className="performance">
          <span>
            تاريخ الطلب<b>{localDate(order.at, true)}</b>
          </span>
          <span>
            العميل<b>{order.customer ?? "—"}</b>
          </span>
          <span>
            التغليف<b>{packageTypes[o?.package_type ?? ""] ?? "غير محدد"}</b>
          </span>
          <span>
            الإجمالي<bdi>{euro(order.amount)}</bdi>
          </span>
          {o?.ship_by && (
            <span>
              موعد الشحن<b>{localDate(o.ship_by)}</b>
            </span>
          )}
          {o?.label_source && (
            <span>
              مصدر الملصق<b>{o.label_source === "own" ? "داخلي فقط" : o.label_source}</b>
            </span>
          )}
        </div>
        <OrderTracking order={order} code={order.tracking} />
        {record && (
          <Notice color={record.inventory_status === "review" ? "amber" : "blue"}>
            <b>bol · قراءة فقط</b>
            <p>
              {labels[record.inventory_status ?? ""] ?? "لا توجد حركة مستودع مثبتة"}{" "}
              {record.inventory_note ?? ""}
            </p>
          </Notice>
        )}
        {order.lines.map((l, i) => (
          <div className="line-up order-entry" key={i}>
            <div className="item-cell">
              <Thumb
                src={l.snapshot?.image_url ?? l.mother?.image_url ?? l.offer?.bol_image_url}
                size={56}
              />
              <div>
                {l.mother && allowed("المنتجات") ? (
                  <Jump href={"/mothers?item=" + l.mother.id} className="text-btn">
                    {l.title}
                  </Jump>
                ) : (
                  <b>{l.title}</b>
                )}
                <small className="muted">
                  <bdi>{l.code}</bdi> · {l.fulfilment} ·{" "}
                  {l.snapshot?.warehouse_location ??
                    l.mother?.warehouse_location ??
                    "الموقع غير محدد"}
                </small>
              </div>
            </div>
            <span>
              {l.units} وحدة · {l.pieces ?? "—"} قطعة
              {!!l.cancelledUnits && (
                <small className="bad">أُلغي {l.cancelledUnits} من الوحدات</small>
              )}
            </span>
            <bdi>{euro(l.amount)}</bdi>
          </div>
        ))}
        {!order.lines.length && <p>{order.active ? "بيانات البنود غير متوفرة" : "لا بنود نشطة"}</p>}
        <OrderActions orders={[order]} lines={lines} />
      </div>
    </Panel>
  );
}
export function OrderList({ flow = false }: { flow?: boolean }) {
  const market = useMarket();
  const { sales, orders, lines, records, channels } = market;
  const shipments = useSource("shipments", () =>
    supabase.from("bol_readonly_records").select("*").eq("kind", "shipment").order("id"),
  );
  const { canEdit, canOperate, allowed } = usePermissions();
  const { data: me } = useMe();
  const f = useFilters();
  const { get, update } = f;
  const [marked, setMarked] = useState<string[]>([]);
  const source = get("source"),
    stage = get("stage") || get("filter", "all");
  const store = get("store"),
    query = get("search"),
    day = get("day"),
    sort = get("sort", "recent"),
    org = get("org");
  const all = attachShipping(sales.all, shipments.data ?? []);
  const base = orderFilter(all, { source, store, day, query, sort, org });
  const now = new Date();
  const filtered = base.filter((row) => orderMatches(row, stage, now));
  const counts = new Map<string, number>([[stage, filtered.length]]);
  const count = (filter: string) => {
    const seen = counts.get(filter);
    if (seen != null) return seen;
    const total = base.filter((o) => orderMatches(o, filter, now)).length;
    counts.set(filter, total);
    return total;
  };
  const numberFor = (key: string) => (missingOfficial && !count(key) ? "—" : num(count(key)));
  const page = usePages(filtered, f.key, 8);
  const activeId = get("item");
  const current = all.find((o) => o.id === activeId);
  const eligible = page.visible
    .filter((o) => o.source === "manual" || shippingGroups(o).length > 0)
    .map((o) => o.id);
  const picked = filtered.filter((o) => marked.includes(o.id));
  const exporting = picked.length ? picked : filtered;
  const value = totalKnown(filtered.filter((o) => o.active).map((o) => o.amount));
  const total = filtered.filter((o) => o.active).length;
  const action = (stage: string) => () => {
    setMarked([]);
    update({ stage, filter: "", item: "" }, false);
  };
  const missingOfficial = unknownOrders(channels.data, source, org);
  const ready =
    !!channels.data &&
    (source === "manual" || !!records.data) &&
    (source === "bol" || (!!orders.data && !!lines.data));
  const headers = [
    "رقم الطلب",
    "القناة",
    "المتجر",
    "المنتجات",
    "الكمية",
    "قيمة الطلب",
    "الحالة",
    "التاريخ",
    "كود الشحن",
  ];
  if (source === "legacy")
    return (
      <div className="stack">
        <Jump href="/orders" className="text-btn">
          جميع الطلبات
        </Jump>
        <LegacyOrders />
      </div>
    );
  return (
    <div className="stack">
      <SourceHealth sources={[...market.sources, shipments]} />
      {missingOfficial && (
        <Notice color="amber">أول قراءة كاملة للطلبات غير مثبتة. نعرض السجلات المحفوظة فقط.</Notice>
      )}
      {!ready ? null : get("returnId") ? (
        <div className="stack">
          <Jump className="text-btn" href="/orders">
            كل الطلبات
          </Jump>
          <RetailRecords
            key={get("returnId")}
            returnId={get("returnId")}
            shipments={shipments.data}
            orders={records.data}
            channels={channels.data}
          />
        </div>
      ) : activeId ? (
        current ? (
          <OrderDetails order={current} lines={lines.data ?? []} />
        ) : (
          <EmptyState
            action={
              <Jump href="/orders" className="control">
                كل الطلبات
              </Jump>
            }
          >
            الطلب غير متاح
          </EmptyState>
        )
      ) : (
        <>
          <div className="toolbar">
            <div className="controls">
              <Jump className="control ghost" href="/order-flow?section=best">
                الأكثر مبيعًا
              </Jump>
              <Jump className="control ghost" href={flow ? "/orders" : "/order-flow?stage=packing"}>
                <Printer size={16} />
                {flow ? "جميع الطلبات" : "تأكيد الطلبات"}
              </Jump>
            </div>
            <div className="controls">
              {canEdit && allowed("المنتجات") && (
                <Jump className="control secondary" href="/order-flow?section=new">
                  <Plus size={18} />
                  إضافة طلب
                </Jump>
              )}
              <FileExport
                headers={headers}
                name="orders"
                rows={exporting.map((o) => [
                  o.ref,
                  o.source,
                  o.store,
                  o.lines.map((l) => l.title).join("، "),
                  o.lines.reduce((a, l) => a + l.units, 0),
                  o.active ? euro(o.amount) : "—",
                  stages[o.stage],
                  localDate(o.at, true),
                  o.tracking,
                ])}
              />
            </div>
          </div>
          <div className="stats">
            <Stat
              title="إجمالي الطلبات"
              value={missingOfficial && !base.length ? "—" : num(base.length)}
              icon={ShoppingCart}
              foot="طلب مسجل"
              onClick={action("all")}
            />
            <Stat
              title="جديد"
              value={<span className="good">{numberFor("new")}</span>}
              color="green"
              foot="بانتظار التأكيد"
              icon={Box}
              onClick={action("new")}
              active={stage === "new"}
            />
            <Stat
              title="قيد التجهيز"
              value={numberFor("preparing")}
              icon={Package}
              color="amber"
              foot="يتم تحضيرها الآن"
              onClick={action("preparing")}
              active={stage === "preparing"}
            />
            <Stat
              title="تم الشحن"
              value={<span className="emph">{numberFor("shipped")}</span>}
              icon={Truck}
              color="blue"
              foot="بالطريق للعميل"
              onClick={action("shipped")}
              active={stage === "shipped"}
            />
            <Stat
              title="تم التسليم"
              value={<span className="good">{numberFor("delivered")}</span>}
              icon={CheckCircle2}
              color="green"
              foot="اكتمل التوصيل"
              onClick={action("delivered")}
              active={stage === "delivered"}
            />
            <Stat
              title="ملغي / مرتجع"
              value={<span className="bad">{numberFor("closed")}</span>}
              icon={Ban}
              color="red"
              foot="متابعة السجل"
              onClick={action("closed")}
              active={stage === "closed"}
            />
          </div>
          <div className="filters order-filters">
            <SelectFilter
              label="الحالة"
              placeholder=""
              value={stage}
              change={(s) => action(s)()}
              options={Object.entries(filters)}
            />
            <SelectFilter
              label="القناة"
              value={source}
              change={(v) => update({ source: v, store: "" })}
              options={[
                ["bol", "bol"],
                ["manual", "يدوي"],
              ]}
            />
            <SelectFilter
              label="المتجر"
              value={store}
              change={(v) => update({ store: v })}
              options={distinct(all.map((o) => o.store)).map((name) => [name, name])}
            />
            {me && me.companies.length > 1 && (
              <SelectFilter
                label="الشركة"
                value={org}
                change={(v) => update({ org: v })}
                options={me.companies.map((c) => [c.id, c.name])}
              />
            )}
            <input
              type="date"
              aria-label="تاريخ الطلب"
              value={day}
              onChange={(e) => update({ day: e.target.value })}
            />
            <SelectFilter
              label="ترتيب"
              value={sort}
              change={(v) => update({ sort: v })}
              placeholder=""
              options={[
                ["recent", "ترتيب · الأحدث"],
                ["first", "الأقدم"],
                ["value", "قيمة الطلب"],
              ]}
            />
          </div>
          <div className="filters order-search">
            <SearchBox
              label="البحث بالطلب أو المنتج أو العميل أو كود الشحن"
              value={query}
              change={(v) => update({ search: v })}
            />
            <div className="chips">
              {[
                "all",
                "new",
                "preparing",
                "confirmed",
                "awaiting_shipment",
                "shipped",
                "delivered",
                "cancelled",
                "returned",
                "late",
                ...(count("review") ? ["review"] : []),
              ].map((id) => (
                <button type="button" onClick={action(id)} key={id} aria-pressed={id === stage}>
                  {filters[id]}
                  <b>{num(count(id))}</b>
                </button>
              ))}
            </div>
            {f.key && (
              <Jump href="/orders" className="text-btn">
                مسح الفلاتر
              </Jump>
            )}
          </div>
          {stage !== "all" && (
            <h2 className="subtitle">
              {filters[stage]} · {num(filtered.length)}
            </h2>
          )}
          {picked.length > 0 ? (
            <Notice action={<Btn onClick={() => setMarked([])}>إلغاء التحديد</Btn>}>
              <b>{picked.length} طلب محدد</b>
              <OrderActions orders={picked} lines={lines.data ?? []} onDone={() => setMarked([])} />
            </Notice>
          ) : count("new") > 0 && stage === "all" ? (
            <Notice
              icon={ShieldCheck}
              action={
                <Btn onClick={action("new")}>
                  عرض الطلبات الجديدة <ChevronLeft size={17} />
                </Btn>
              }
            >
              <strong>{numberFor("new")} طلب جديد بانتظار المعالجة</strong>
              <p>راجع مواعيد الطلبات الجديدة لتجهيزها في الوقت المحدد.</p>
            </Notice>
          ) : null}
          {source === "bol" && <Pill color="blue">طلبات bol للقراءة فقط</Pill>}
          <section className="panel orders-table">
            {filtered.length > 0 ? (
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      <th>
                        {canOperate && eligible.length > 0 ? (
                          <input
                            type="checkbox"
                            aria-label="تحديد طلبات الصفحة المتاحة"
                            checked={eligible.every((id) => marked.includes(id))}
                            onChange={() => setMarked(pickAll(marked, eligible))}
                          />
                        ) : (
                          <span>#</span>
                        )}
                      </th>
                      <th>رقم الطلب</th>
                      <th>القناة والمتجر</th>
                      <th>المنتج</th>
                      <th>الكمية</th>
                      <th>القيمة</th>
                      <th>الحالة</th>
                      <th>تاريخ الطلب</th>
                      <th>إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.visible.map((o, i) => {
                      const first = o.lines[0];
                      const path = f.href({ item: o.id });
                      const qty = o.lines.reduce((n, l) => n + l.units, 0);
                      return (
                        <tr key={o.id} className={o.late ? "late-order" : ""}>
                          <td>
                            {canOperate && eligible.includes(o.id) ? (
                              <input
                                type="checkbox"
                                aria-label={`تحديد ${o.ref}`}
                                checked={marked.includes(o.id)}
                                onChange={() => setMarked(pickAll(marked, [o.id]))}
                              />
                            ) : (
                              page.offset + i + 1
                            )}
                          </td>
                          <td>
                            <Jump className="text-btn" href={path}>
                              <bdi>#{o.ref}</bdi>
                            </Jump>
                            <small className="muted">
                              {distinct(o.lines.map((l) => l.fulfilment)).join(" · ")}
                            </small>
                          </td>
                          <td>
                            {o.source === "bol" ? (
                              <span className="bolt">bol</span>
                            ) : (
                              <Pill dot={false}>يدوي</Pill>
                            )}
                            <small className="muted">{o.store}</small>
                          </td>
                          <td>
                            <Jump className="item-cell" href={path}>
                              <Thumb
                                size={47}
                                src={
                                  first?.snapshot?.image_url ??
                                  first?.mother?.image_url ??
                                  first?.offer?.bol_image_url
                                }
                              />
                              <div>
                                <b>{first?.title ?? (o.active ? "غير محدد" : "لا بنود نشطة")}</b>
                                <small className="muted">
                                  {o.lines.length > 1 ? `+ ${o.lines.length - 1} بند` : first?.code}
                                </small>
                              </div>
                            </Jump>
                          </td>
                          <td>
                            {num(qty)}
                            {!o.active && first?.cancelledUnits != null && (
                              <small className="muted">
                                أُلغي{" "}
                                {num(o.lines.reduce((n, l) => n + (l.cancelledUnits ?? 0), 0))}
                              </small>
                            )}
                          </td>
                          <td>
                            <bdi>{o.active ? euro(o.amount) : "—"}</bdi>
                          </td>
                          <td>
                            <OrderStatus order={o} />
                            {o.stage === "shipped" && <OrderTracking order={o} code={o.tracking} />}
                          </td>
                          <td>
                            {o.at ? (
                              <time dateTime={o.at}>
                                {new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
                                  timeZone: "Europe/Amsterdam",
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                }).format(new Date(o.at))}
                              </time>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td>
                            <div className="actions">
                              <Jump className="icon-btn" title="عرض الطلب" href={path}>
                                <Eye size={17} />
                              </Jump>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                action={
                  <Jump href="/orders" className="control">
                    كل الطلبات
                  </Jump>
                }
              >
                {all.length ? "لا طلبات مطابقة" : "لم تُسجّل طلبات بعد"}
              </EmptyState>
            )}
            <Pages {...page.controls}>
              <span>
                إجمالي المبيعات <bdi>{euro(value)}</bdi>
              </span>
              <span>
                متوسط قيمة الطلب{" "}
                <bdi>{value != null && total ? euro(Math.round(value / total)) : "—"}</bdi>
              </span>
            </Pages>
          </section>
          <RetailRecords
            shipments={shipments.data}
            orders={records.data}
            channels={channels.data}
          />
          <Jump href="/orders?source=legacy" className="text-btn">
            طلبات نظام المكوّنات
          </Jump>
        </>
      )}
    </div>
  );
}
