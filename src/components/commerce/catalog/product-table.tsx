import { canReport } from "@/lib/finance-report";
import { Fragment, useState } from "react";
import {
  Boxes,
  ChevronDown,
  ChevronLeft,
  CirclePause,
  Package,
  PackageX,
  Plus,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import {
  applyProductFilters,
  catalogFilters,
  type CatalogDialog,
  type Product,
} from "@/lib/catalog-view";
import { euro, numberLabel as num } from "@/lib/commerce";
import { pickAll, useFilters } from "@/lib/commerce-ui";
import { useMe, usePermissions } from "@/lib/auth";
import { useChange, valueOf } from "@/lib/commerce-queries";
import { supabase } from "@/integrations/supabase/client";
import {
  Btn,
  EmptyState,
  FileExport,
  IconBtn,
  Jump,
  Modal,
  Notice,
  Pages,
  Pill,
  SearchBox,
  Stat,
  Thumb,
} from "../kit";
import { usePages } from "../ui-tools";
import { SelectFilter } from "../fields";
import { ProductActions, ProductStatus, OfferRows } from "./elements";

export function ProductTable({
  rows,
  open,
  salesReady,
  incomeReady,
}: {
  rows: Product[];
  open: (action: CatalogDialog) => void;
  salesReady: boolean;
  incomeReady: boolean;
}) {
  const filters = useFilters();
  const { get, update } = filters;
  const [expanded, expand] = useState("");
  const [picked, pick] = useState<string[]>([]);
  const [batch, setBatch] = useState("");
  const [review, setReview] = useState(false);
  const { data: me } = useMe();
  const { canEdit, allowed } = usePermissions();
  const change = useChange();
  const search = get("search"),
    filter = get("view") === "alerts" && get("filter") === "all" ? "alerts" : get("filter", "all"),
    store = get("store"),
    sort = get("sort", "created"),
    org = get("org");
  const items = applyProductFilters(rows, search, filter, store, sort, org);
  const page = usePages(items, filters.key, 8);
  const count = (key: string) =>
    rows.filter((p) => p.flags[key] && (!org || p.m.organization_id === org)).length;
  const flagged = rows.filter(
    (p) =>
      (p.flags["review"] || p.flags["red"] || p.flags["zero"]) &&
      (!org || p.m.organization_id === org),
  );
  const selected = items.filter((row) => picked.includes(row.m.id));
  const pageIds = page.visible.map((row) => row.m.id);
  const toExport = selected.length ? selected : items;
  const action = (id: string) => () => update({ filter: id, view: "", search: "", store: "" });
  const confirm = () =>
    change.run(async () => {
      await valueOf(
        supabase.rpc("catalog_batch", {
          _org: selected[0]!.m.organization_id,
          _ids: selected.map((row) => row.m.id),
          _status: batch,
        }),
      );
      setBatch("");
      pick([]);
    }, "تم تعديل حالة المنتجات المحددة");
  const mixed = new Set(selected.map((row) => row.m.organization_id)).size > 1;
  const permissions = allowed("المالية");
  const showSales = salesReady && allowed("الطلبات");
  const headers = [
    "رقم المنصة",
    "اسم المنتج",
    "SKU",
    "الكمية المتاحة",
    "سعر البيع",
    "الموقع",
    "الحالة",
    "المنتجات الفرعية",
  ];
  return (
    <>
      <div className="toolbar">
        {selected.length > 0 ? (
          <div className="controls">
            <b>{selected.length} محدد</b>
            <Btn disabled={mixed} onClick={() => setBatch("paused")}>
              إيقاف
            </Btn>
            <Btn disabled={mixed} onClick={() => setBatch("active")}>
              تفعيل
            </Btn>
            <Btn variant="ghost" onClick={() => pick([])}>
              إلغاء التحديد
            </Btn>
            {mixed && <span className="bad">اختر منتجات من شركة واحدة</span>}
          </div>
        ) : (
          <span />
        )}
        <div className="controls">
          <FileExport
            headers={headers}
            name="products"
            rows={toExport.map(({ m, available, children }) => [
              m.platform_code,
              m.name,
              m.sku,
              available,
              euro(m.base_price_cents),
              m.warehouse_location,
              m.status,
              children.map((c) => c.ean).join(" "),
            ])}
          >
            {selected.length ? "تصدير المحدد" : "تصدير"}
          </FileExport>
          {canEdit && (
            <Btn variant="primary" onClick={() => open({ action: "create" })}>
              <Plus size={19} />
              إضافة منتج
            </Btn>
          )}
        </div>
      </div>
      <div className="stats">
        <Stat
          icon={Package}
          title="إجمالي الأمّيات"
          value={num(count("all"))}
          foot="منتج مسجل"
          onClick={action("all")}
        />
        <Stat
          icon={Boxes}
          title="نشط"
          color="green"
          value={<span className="good">{num(count("active"))}</span>}
          foot="قيد البيع والتداول"
          onClick={action("active")}
          active={filter === "active"}
        />
        <Stat
          icon={CirclePause}
          title="موقوف"
          color="slate"
          value={num(count("paused"))}
          foot="موقوف مؤقتًا"
          onClick={action("paused")}
          active={filter === "paused"}
        />
        <Stat
          icon={PackageX}
          title="صفر مخزون"
          color="amber"
          value={<span className="bad">{num(count("zero"))}</span>}
          foot="نفدت الكمية"
          onClick={action("zero")}
          active={filter === "zero"}
        />
        <Stat
          icon={TriangleAlert}
          title="لازم مراجعة"
          color="red"
          value={<span className="bad">{num(count("review"))}</span>}
          foot={<span className="bad">{num(count("red"))} بهامش منخفض</span>}
          onClick={action("review")}
          active={filter === "review"}
        />
      </div>
      <div className="filters">
        <SelectFilter
          label="تصنيف"
          value={filter}
          change={(v) => update({ filter: v, view: "" })}
          options={Object.entries(catalogFilters)}
          placeholder=""
        />
        {me && me.companies.length > 1 && (
          <SelectFilter
            label="الشركة"
            value={org}
            change={(v) => update({ org: v })}
            options={me.companies.map((c) => [c.id, c.name])}
          />
        )}
        <SelectFilter
          label="ترتيب حسب"
          value={sort}
          change={(v) => update({ sort: v })}
          placeholder=""
          options={
            showSales
              ? [
                  ["created", "تاريخ الإنشاء · الأحدث"],
                  ["oldest", "تاريخ الإنشاء · الأقدم"],
                  ["most", "الأكثر مبيعًا · 30 يومًا"],
                  ["least", "الأقل مبيعًا · 30 يومًا"],
                ]
              : [
                  ["created", "الأحدث"],
                  ["oldest", "الأقدم"],
                ]
          }
        />
        <SearchBox
          label="ابحث بالمتجر أو القناة"
          value={store}
          change={(v) => update({ store: v })}
        />
        <SearchBox
          label="اسم أو رقم الأم أو الباركود"
          value={search}
          change={(v) => update({ search: v })}
        />
      </div>
      <div className="chips">
        {["review", "red", "zero", "paused", "all", "bundle", "reorder"].map((id) => (
          <button type="button" key={id} onClick={action(id)} aria-pressed={filter === id}>
            {catalogFilters[id]}
            <b>{num(count(id))}</b>
          </button>
        ))}
      </div>
      <section className="panel product-table">
        {flagged.length > 0 && (
          <Notice
            color="red"
            icon={ShieldAlert}
            action={
              <Btn onClick={() => setReview(true)}>
                مراجعة مجمعة
                <ChevronLeft size={16} />
              </Btn>
            }
          >
            <strong>تنبيه · {num(flagged.length)} أمية تحتاج مراجعة</strong>
            <p>تشمل نفاد المخزون أو نقص البيانات أو انخفاض الهامش</p>
          </Notice>
        )}
        {items.length ? (
          <div className="scroller">
            <table className="data">
              <thead>
                <tr>
                  <th>
                    {canEdit && (
                      <input
                        type="checkbox"
                        aria-label="تحديد الصفحة"
                        checked={pageIds.every((id) => picked.includes(id))}
                        onChange={() => pick(pickAll(picked, pageIds))}
                      />
                    )}
                  </th>
                  <th>المنتج</th>
                  <th>رقم الأم وSKU</th>
                  <th>الكمية</th>
                  <th>سعر البيع</th>
                  <th>الحالة</th>
                  <th>الأولاد</th>
                  {permissions && <th>الربح · 30 يومًا</th>}
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {page.visible.map((row) => {
                  const { m, children, available, image, aggregate, financials } = row;
                  const shown = expanded === m.id;
                  const accounts = [
                    ...new Set(children.map((c) => c.store_name || c.seller_account)),
                  ];
                  return (
                    <Fragment key={m.id}>
                      <tr className={shown ? "selected" : ""}>
                        <td>
                          {canEdit && (
                            <input
                              type="checkbox"
                              aria-label={`تحديد ${m.sku}`}
                              checked={picked.includes(m.id)}
                              onChange={() => pick(pickAll(picked, [m.id]))}
                            />
                          )}
                        </td>
                        <td>
                          <div className="item-cell">
                            <IconBtn
                              title={`عروض ${m.sku}`}
                              aria-expanded={shown}
                              onClick={() => expand(shown ? "" : m.id)}
                            >
                              {shown ? <ChevronDown size={16} /> : <ChevronLeft size={16} />}
                            </IconBtn>
                            <Jump href={filters.href({ item: m.id })} className="item-cell">
                              <Thumb src={image} size={49} />
                              <div>
                                <b>{m.name}</b>
                                <small className="muted">
                                  {m.warehouse_location ?? "الموقع غير محدد"}
                                </small>
                              </div>
                            </Jump>
                          </div>
                        </td>
                        <td>
                          <bdi>{m.platform_code}</bdi>
                          <small className="muted">
                            <bdi>{m.sku}</bdi>
                          </small>
                        </td>
                        <td>
                          <b>{num(available)}</b>
                          <div className="meter">
                            <i
                              style={{
                                width: `${Math.min(100, (available * 100) / Math.max(1, m.on_hand, m.reorder_point))}%`,
                                background: row.flags["reorder"] ? "#ef8919" : "#0964dd",
                              }}
                            />
                          </div>
                        </td>
                        <td>
                          <bdi>{euro(m.base_price_cents)}</bdi>
                        </td>
                        <td>
                          <ProductStatus row={row} />
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => expand(shown ? "" : m.id)}
                            aria-expanded={shown}
                          >
                            <Pill color="blue" dot={false}>
                              {children.length} أولاد
                            </Pill>
                          </button>
                          <small className="muted">{accounts.slice(0, 2).join(" · ")}</small>
                        </td>
                        {permissions && (
                          <td>
                            {showSales &&
                            incomeReady &&
                            financials &&
                            canReport(me?.companies, m.organization_id) ? (
                              <>
                                <bdi
                                  className={
                                    financials.profit == null
                                      ? "muted"
                                      : financials.profit < 0
                                        ? "bad"
                                        : "good"
                                  }
                                >
                                  {euro(financials.profit)}
                                </bdi>
                                <small className="muted">
                                  {num(row.sold)} {aggregate?.pieces != null ? "قطعة" : "وحدة"}
                                </small>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                        )}
                        <td>
                          <ProductActions row={row} open={open} />
                        </td>
                      </tr>
                      {shown && (
                        <tr className="detail">
                          <td colSpan={permissions ? 9 : 8}>
                            {children.length ? (
                              <OfferRows row={row} items={children} open={open} />
                            ) : (
                              <span>لا عروض مرتبطة حاليًا</span>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            action={
              <Jump className="control" href="/mothers">
                إلغاء التصفية
              </Jump>
            }
          >
            {rows.length ? "لا توجد منتجات مطابقة" : "لم تُسجل منتجات بعد"}
          </EmptyState>
        )}
        <Pages {...page.controls}>
          <span>
            إجمالي الوحدات المتاحة{" "}
            {num(items.filter((p) => !p.flags["bundle"]).reduce((s, p) => s + p.available, 0))}
          </span>
        </Pages>
      </section>
      <Modal open={!!batch} close={() => setBatch("")} title="تأكيد التعديل الجماعي">
        <p>
          سيُطبّق {batch === "active" ? "التفعيل" : "الإيقاف"} على {selected.length} أمية في النظام.
          لن تُرسل تغييرات إلى القنوات الخارجية.
        </p>
        <div className="form-end">
          <Btn
            variant="primary"
            onClick={confirm}
            disabled={!selected.length || mixed || change.pending}
          >
            تأكيد
          </Btn>
          <Btn onClick={() => setBatch("")}>رجوع</Btn>
        </div>
      </Modal>
      <Modal open={review} close={() => setReview(false)} title="مراجعة مجمعة">
        <div className="picker">
          {flagged.map(({ m, reasons, flags, image }) => (
            <button
              type="button"
              key={m.id}
              onClick={() => {
                setReview(false);
                update({ item: m.id }, false);
              }}
            >
              <Thumb size={35} src={image} />
              <span>
                <b>{m.name}</b>
                <small>
                  {[flags["zero"] ? "نفد المخزون" : "", ...reasons].filter(Boolean).join(" · ")}
                </small>
              </span>
              <ChevronLeft size={16} />
            </button>
          ))}
        </div>
        <Jump href="/mothers?filter=alerts" className="control">
          عرض جميع التنبيهات
        </Jump>
      </Modal>
    </>
  );
}
