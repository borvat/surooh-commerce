import { useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  Box,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Eye,
  MapPin,
  Plus,
  ScanBarcode,
  Snowflake,
  Warehouse,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe, usePermissions } from "@/lib/auth";
import { euro, localDate, totalKnown } from "@/lib/commerce";
import { useCatalog, useSource } from "@/lib/commerce-queries";
import { useFilters, distinct } from "@/lib/commerce-ui";
import { countNames, rackOf, stockrooms, stockStates, zoneOf } from "@/lib/stockroom";
import {
  Btn,
  CopyText,
  EmptyState,
  FileExport,
  IconBtn,
  Jump,
  Notice,
  Pages,
  Panel,
  Pill,
  SearchBox,
  SourceHealth,
  Stat,
  Thumb,
} from "../kit";
import { SelectFilter } from "../fields";
import { usePages, type Tone } from "../ui-tools";
import { Operation, type Work } from "./actions";
const colors: Record<string, Tone> = {
  pending: "blue",
  available: "green",
  low: "amber",
  zero: "red",
  unknown: "slate",
};
export function Stockroom() {
  const market = useCatalog(),
    { data: me } = useMe(),
    rights = usePermissions(),
    f = useFilters();
  const org = me?.orgId ?? "";
  const wh = useSource("warehouses", () =>
    supabase.from("warehouses").select("*").order("name").order("id"),
  );
  const locations = useSource("locations", () =>
    supabase.from("warehouse_locations").select("*").order("code").order("id"),
  );
  const counts = useSource("counts", () =>
    supabase
      .from("warehouse_counts")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id"),
  );
  const activities = useSource("stock-events", () =>
    supabase
      .from("mother_activity")
      .select("*")
      .in("event", ["count", "move", "correction", "receipt", "rejected"])
      .order("id", { ascending: false }),
  );
  const warehouses = (wh.data ?? []).filter((w) => w.active && w.organization_id === org);
  const warehouse = f.get("warehouse"),
    zone = f.get("zone"),
    place = f.get("place"),
    rack = f.get("rack"),
    status = f.get("state"),
    q = f.get("search").trim().toLowerCase();
  const all = (locations.data ?? []).filter(
    (p) => p.organization_id === org && p.active && warehouses.some((w) => w.id === p.warehouse_id),
  );
  const spots = all.filter((p) => !warehouse || p.warehouse_id === warehouse);
  const items = market.catalog.items.filter(
    (m) => m.organization_id === org && m.kind === "standard",
  );
  const countLog = (counts.data ?? []).filter((c) => c.organization_id === org);
  const { zones, stock, bins } = stockrooms(market.catalog, items, spots, countLog);
  const target = items.find((m) => m.id === f.get("item"));
  const [action, open] = useState<Work>();
  const sources = [...market.sources, wh, locations, counts, activities];
  const ready = sources.every((s) => !!s.data);
  const task =
    action ??
    (ready && rights.canOperate && f.get("section") === "count"
      ? { type: "count" }
      : ready && target && rights.canOperate && f.get("section") === "move"
        ? { type: "move", m: target }
        : null);
  const active = stock.filter((x) => !warehouse || x.location);
  const dict = (key: string) => active.filter((x) => x.state === key).length;
  const show = (state: string) =>
    f.update({ state: status === state ? "" : state, zone: "", rack: "", place: "", search: "" });
  const rows = active.filter(
    ({ m, state, location: p }) =>
      (!status || state === status) &&
      (!zone || (p && zoneOf(p) === zone)) &&
      (!rack || (p && rackOf(p) === rack)) &&
      (!place || p?.id === place) &&
      (!q ||
        [market.catalog.keywords(m), m.warehouse_location, p?.name, p?.barcode, m.internal_barcode]
          .join(" ")
          .toLowerCase()
          .includes(q)),
  );
  const pages = usePages(rows, f.key, 8);
  const [more, setMore] = useState(false);
  const zonesShown = more ? zones : zones.slice(0, 4);
  const [history, setHistory] = useState("pending");
  const log = usePages(
    countLog.filter((x) => history === "all" || history === x.state),
    history,
    5,
  );
  const events = usePages(
    (activities.data ?? []).filter(
      (a) => a.organization_id === org && (!target || target.id === a.mother_id),
    ),
    org + "-" + (target?.id ?? ""),
    6,
  );
  const available = (n: number) => (ready ? n : "—");
  const selected = spots.find((p) => p.id === place);
  const stockQty = rows.some((x) => x.m.stock_pending)
    ? null
    : rows.reduce((s, x) => s + x.m.on_hand, 0);
  const value = totalKnown(
    rows.map(({ m }) =>
      m.stock_pending
        ? null
        : m.on_hand === 0
          ? 0
          : m.purchase_price_cents == null
            ? null
            : m.purchase_price_cents * m.on_hand,
    ),
  );
  return (
    <div className="stack stockroom">
      <SourceHealth sources={sources} />
      <div className="toolbar">
        <div className="controls">
          {rights.canOperate && (
            <Btn onClick={() => open({ type: "count" })} disabled={!ready || !items.length}>
              <ClipboardCheck size={18} />
              جرد شامل
            </Btn>
          )}
          {rights.canEdit && rights.allowed("المنتجات") && (
            <Jump className="control secondary" href="/mothers?new=1">
              <Plus size={18} />
              إضافة منتج
            </Jump>
          )}
          {rights.canOperate && warehouses.length > 0 && (
            <Btn onClick={() => open({ type: "location" })}>
              <MapPin size={16} />
              إضافة موقع
            </Btn>
          )}
          {rights.isAdmin && (
            <Btn onClick={() => open({ type: "warehouse" })}>
              <Plus size={16} />
              مستودع
            </Btn>
          )}
          <FileExport
            name="warehouse-stock"
            headers={[
              "الأمية",
              "المنتج",
              "SKU",
              "الموقع",
              "الرصيد",
              "المحجوز",
              "المتاح",
              "آخر جرد",
            ]}
            rows={
              ready
                ? rows.map(({ m, available, count }) => [
                    m.platform_code,
                    m.name,
                    m.sku,
                    m.warehouse_location,
                    m.stock_pending ? null : m.on_hand,
                    m.reserved,
                    m.stock_pending ? null : available,
                    count?.created_at,
                  ])
                : []
            }
          />
        </div>
        {warehouses.length > 1 && (
          <SelectFilter
            label="المستودع"
            value={warehouse}
            change={(warehouse) => f.update({ warehouse, place: "", zone: "", rack: "" })}
            options={warehouses.map((w) => [w.id, w.name])}
          />
        )}
      </div>
      <div className="stats">
        <Stat
          title="إجمالي الأصناف"
          value={available(active.length)}
          icon={Box}
          foot="صنف مخزّن"
          onClick={() => show("")}
        />
        <Stat
          title="إجمالي المواقع"
          value={available(spots.length)}
          icon={Warehouse}
          color="violet"
          foot="موقع تخزين"
          onClick={() => setMore(!more)}
        />
        <Stat
          title="مواقع مشغولة"
          value={available(bins.size)}
          icon={CheckCircle2}
          color="green"
          foot={
            ready && spots.length
              ? Math.round((bins.size * 100) / spots.length) + "% من المواقع"
              : "—"
          }
        />
        <Stat
          title="كمية منخفضة"
          value={available(dict("low"))}
          icon={AlertTriangle}
          color="amber"
          foot="تحتاج إعادة طلب"
          active={status === "low"}
          onClick={() => show("low")}
        />
        <Stat
          title="نافد"
          value={available(dict("zero"))}
          icon={XCircle}
          color="red"
          foot="يحتاج متابعة"
          active={status === "zero"}
          onClick={() => show("zero")}
        />
      </div>
      <div className="split stock-overview">
        <Panel
          title="خريطة المواقع والأرفف"
          hint="حالة الإشغال حسب المنطقة"
          tools={
            <Btn variant="ghost" onClick={() => setMore(!more)}>
              {more ? "عرض مختصر" : "عرض كل المواقع"}
              <ChevronLeft size={16} />
            </Btn>
          }
        >
          {zonesShown.length ? (
            <div className="zone-grid">
              {zonesShown.map(({ key, places, occupied, cold }, i) => (
                <div
                  className="zone"
                  key={key}
                  style={
                    {
                      "--zone": ["#1566dc", "#0aa479", "#e89809", "#3480d9"][i % 4],
                    } as React.CSSProperties
                  }
                >
                  <button
                    onClick={() =>
                      f.update({
                        zone: zone === key ? "" : key,
                        rack: "",
                        place: "",
                        state: "",
                        search: "",
                      })
                    }
                    aria-pressed={zone === key}
                  >
                    {cold && <Snowflake size={15} />}منطقة <bdi>{key}</bdi>
                  </button>
                  <div className="bins">
                    {places.slice(0, more ? places.length : 12).map((p) => {
                      const group = bins.get(p.id) ?? [];
                      const title =
                        p.code + " · " + (group.map((m) => m.name).join("، ") || "فارغ");
                      return (
                        <button
                          aria-pressed={p.id === place}
                          onClick={() =>
                            f.update({
                              zone: key,
                              place: p.id === place ? "" : p.id,
                              rack: "",
                              state: "",
                              search: "",
                            })
                          }
                          title={title}
                          aria-label={title}
                          className={group.length ? "occupied" : ""}
                          key={p.id}
                        >
                          {p.cold && <Snowflake size={14} />}
                        </button>
                      );
                    })}
                  </div>
                  <span>
                    <bdi>
                      {occupied} / {places.length}
                    </bdi>{" "}
                    موقع
                  </span>
                  <div className="zone-fill">
                    <i style={{ width: (100 * occupied) / places.length + "%" }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState>لا توجد مواقع مسجلة. أضف مستودعًا ومواقع تخزين للبدء.</EmptyState>
          )}
          {more && (
            <div className="chips pad">
              {spots.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={p.id === place}
                  onClick={() =>
                    f.update({
                      place: p.id === place ? "" : p.id,
                      zone: "",
                      rack: "",
                      state: "",
                      search: "",
                    })
                  }
                >
                  {p.code} · {bins.get(p.id)?.length ?? 0}
                </button>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="تنبيهات المخزون" tools={<Bell size={20} />}>
          {(["low", "zero", "pending"] as const).map((id, i) => (
            <button key={id} className="stock-alert" onClick={() => show(id)}>
              <Pill color={colors[id] ?? "blue"}>
                {available(dict(id))}{" "}
                {["صنف بكمية منخفضة", "أصناف نافدة", "عمليات بانتظار الاعتماد"][i]}
              </Pill>
              <small>{["عند حد إعادة الطلب أو أقل", "المتاح صفر", "مراجعة فروق الجرد"][i]}</small>
              <ChevronLeft size={15} />
            </button>
          ))}
        </Panel>
      </div>
      <div className="filters">
        <SelectFilter
          label="المنطقة"
          value={zone}
          change={(zone) => f.update({ zone, place: "", rack: "" })}
          options={zones.map((z) => [z.key, z.key])}
        />
        <SelectFilter
          label="الرف"
          value={rack}
          change={(rack) => f.update({ rack, place: "" })}
          options={distinct(spots.filter((p) => !zone || zone === zoneOf(p)).map(rackOf)).map(
            (z) => [z, z],
          )}
        />
        <SelectFilter
          label="الحالة"
          value={status}
          change={(state) => f.update({ state })}
          options={Object.entries(stockStates)}
        />
        <SearchBox
          label="البحث بالموقع أو الباركود أو SKU…"
          value={f.get("search")}
          change={(search) => f.update({ search, place: "" })}
        />
      </div>
      <div className="chips">
        {selected && (
          <button aria-pressed={true} onClick={() => f.update({ place: "", zone: "" })}>
            {selected.code} ×
          </button>
        )}
        {["pending", "zero", "low", "available", "unknown", ""].map((k) => (
          <button aria-pressed={k === status} key={k} onClick={() => show(k)}>
            {stockStates[k] ?? "الكل"} <b>{available(k ? dict(k) : active.length)}</b>
          </button>
        ))}
      </div>
      {!rights.allowed("المنتجات") && (
        <Notice color="amber">يلزم إذن المنتجات لعرض أرصدة الأصناف.</Notice>
      )}
      <Panel>
        {rows.length ? (
          <>
            <div className="scroller">
              <table className="data">
                <thead>
                  <tr>
                    {[
                      "#",
                      "المنتج",
                      "رقم الصنف / SKU",
                      "الموقع",
                      "الكمية الحالية",
                      "حالة المخزون",
                      "آخر جرد",
                      "إجراءات",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pages.visible.map(({ m, location, count, state, available }, i) => (
                    <tr key={m.id}>
                      <td>{pages.offset + i + 1}</td>
                      <td>
                        <Jump className="item-cell" href={"/mothers?item=" + m.id}>
                          <Thumb size={44} src={m.image_url} />
                          <div>
                            <b>{m.name}</b>
                            <small>{m.platform_code}</small>
                          </div>
                        </Jump>
                      </td>
                      <td>
                        <CopyText value={m.sku} />
                      </td>
                      <td>
                        {m.warehouse_location ? (
                          <button
                            onClick={() =>
                              f.update({
                                search: m.warehouse_location ?? "",
                                zone: "",
                                rack: "",
                                state: "",
                                place: "",
                              })
                            }
                          >
                            <Pill color={location ? "blue" : "amber"} dot={false}>
                              {location?.cold && <Snowflake size={14} />}
                              <bdi>{m.warehouse_location}</bdi>
                            </Pill>
                          </button>
                        ) : (
                          "غير محدد"
                        )}
                      </td>
                      <td>
                        {m.stock_pending ? (
                          "غير مثبت"
                        ) : (
                          <>
                            <b>{m.on_hand}</b>
                            <small>
                              متاح {available} · محجوز {m.reserved}
                            </small>
                          </>
                        )}
                      </td>
                      <td>
                        <Pill color={colors[state] ?? "slate"}>{stockStates[state]}</Pill>
                      </td>
                      <td>{localDate(count?.created_at ?? null)}</td>
                      <td>
                        <div className="actions">
                          {rights.canOperate && (
                            <>
                              <IconBtn
                                title="مسح وجرد"
                                disabled={state === "pending"}
                                onClick={() => open({ type: "count", m })}
                              >
                                <ScanBarcode size={17} />
                              </IconBtn>
                              <IconBtn
                                title="نقل الموقع"
                                disabled={!all.length}
                                onClick={() => open({ type: "move", m })}
                              >
                                <ArrowRightLeft size={16} />
                              </IconBtn>
                            </>
                          )}
                          <Jump
                            href={"/mothers?item=" + m.id}
                            className="icon-btn"
                            title="عرض المنتج"
                          >
                            <Eye size={16} />
                          </Jump>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="stock-summary">
              إجمالي الكمية {stockQty ?? "غير مثبت"} قطعة · تكلفة المخزون {euro(value)}
            </div>
            <Pages {...pages.controls} />
          </>
        ) : (
          ready && <EmptyState>لا توجد أصناف مطابقة في الموقع المحدد.</EmptyState>
        )}
      </Panel>
      <Panel
        title="عمليات الجرد"
        icon={ClipboardCheck}
        tools={
          <SelectFilter
            label="حالة الجرد"
            placeholder=""
            value={history}
            change={setHistory}
            options={[["all", "كل العمليات"], ...Object.entries(countNames)]}
          />
        }
      >
        {log.visible.length ? (
          <>
            <div className="scroller">
              <table className="data">
                <thead>
                  <tr>
                    {[
                      "الصنف",
                      "الموقع",
                      "المسجل",
                      "الفعلي",
                      "الفرق",
                      "الحالة",
                      "التاريخ",
                      "القرار",
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {log.visible.map((c) => {
                    const m = market.catalog.byId.get(c.mother_id ?? "");
                    return (
                      <tr key={c.id}>
                        <td>{m?.name ?? c.barcode}</td>
                        <td>{c.location_code ?? "—"}</td>
                        <td>{c.system_qty}</td>
                        <td>{c.counted_qty}</td>
                        <td className={c.variance ? "bad" : "good"}>{c.variance}</td>
                        <td>{countNames[c.state]}</td>
                        <td>{localDate(c.created_at, true)}</td>
                        <td>
                          {rights.isAdmin && m && c.state === "pending" ? (
                            <div className="controls">
                              <Btn onClick={() => open({ type: "approve", count: c, m })}>
                                اعتماد
                              </Btn>
                              <Btn onClick={() => open({ type: "reject", count: c, m })}>رفض</Btn>
                            </div>
                          ) : (
                            (c.reason ?? "—")
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pages {...log.controls} />
          </>
        ) : (
          <EmptyState>لا توجد عمليات ضمن هذه الحالة.</EmptyState>
        )}
      </Panel>
      <Panel
        title="حركة المستودع"
        tools={
          <Jump className="control secondary" href="/warehouse?section=components">
            عمليات المكوّنات
          </Jump>
        }
      >
        {events.visible.length ? (
          <>
            <div className="pad stack">
              {events.visible.map((a) => (
                <div key={a.id} className="toolbar">
                  <b>{market.catalog.byId.get(a.mother_id ?? "")?.name}</b>
                  <span>{a.detail}</span>
                  <small>
                    {a.actor_id === me?.id
                      ? "أنت"
                      : "معرّف " + (a.actor_id?.slice(0, 8) ?? "النظام")}{" "}
                    · {localDate(a.created_at, true)}
                  </small>
                </div>
              ))}
            </div>
            <Pages {...events.controls} />
          </>
        ) : (
          <EmptyState>لا توجد حركات جرد أو نقل مسجلة بعد.</EmptyState>
        )}
      </Panel>
      {task && (
        <Operation
          org={org}
          task={task}
          products={items}
          offers={market.offers.data ?? []}
          locations={all}
          warehouses={warehouses}
          close={() => {
            open(undefined);
            if (f.get("section")) f.update({ section: "", item: "" });
          }}
        />
      )}
    </div>
  );
}
