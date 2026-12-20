import { useState } from "react";
import {
  Box,
  Check,
  ChartLine,
  Ellipsis,
  History,
  Layers3,
  Link2,
  Package,
  PenLine,
  Plus,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { euro, localDate, type Catalog, type Offer } from "@/lib/commerce";
import { distinct, labelOf, useFilters } from "@/lib/commerce-ui";
import { listingQty, listingStore, type CatalogDialog, type Product } from "@/lib/catalog-view";
import { useSource } from "@/lib/commerce-queries";
import { canReport } from "@/lib/finance-report";
import { useMe, usePermissions } from "@/lib/auth";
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
  Thumb,
} from "../kit";
import { usePages } from "../ui-tools";
import { SelectFilter } from "../fields";
import { OfferRows, ProductStatus } from "./elements";
import { ProductForm } from "./product-form";

type Open = (action: CatalogDialog) => void;
function OfferPanel({ product, pack, open }: { product: Product; pack: boolean; open: Open }) {
  const { canEdit } = usePermissions();
  const [channel, setChannel] = useState("");
  const rows = product.children.filter((c) => c.pieces_from_mother > 1 === pack);
  const items = rows.filter((c) => !channel || listingStore(c) === channel);
  const page = usePages(items, channel, 6);
  const headers = ["المتجر", "الباركود", "SKU", "القطع", "السعر", "الكمية", "الحالة"];
  const values = (c: Offer) => [
    listingStore(c),
    c.ean,
    c.child_sku,
    c.pieces_from_mother,
    euro(c.price_cents),
    listingQty(c, product.available),
    c.paused ? "موقوف" : c.mapping_status,
  ];
  return (
    <Panel
      title={
        <>
          {pack ? "متغيرات الباكيتات" : "المنتجات الفرعية"}{" "}
          <Pill color="blue" dot={false}>
            {rows.length}
          </Pill>
        </>
      }
      icon={pack ? Layers3 : Box}
      hint={pack ? "عدد الباكيتات الكاملة من الرصيد المتاح" : "كل عرض يمثل ربطًا بقناة بيع محددة"}
      tools={
        <>
          {canEdit && (
            <Btn
              variant="primary"
              onClick={() => open({ action: pack ? "pack" : "link", product })}
            >
              <Plus size={16} />
              {pack ? "إضافة متغير باكيت" : "إضافة منتج فرعي"}
            </Btn>
          )}
          {rows.length > 1 && (
            <SelectFilter
              label="تصفية القناة"
              value={channel}
              change={setChannel}
              options={distinct(rows.map(listingStore)).map((v) => [v, v])}
            />
          )}
          <FileExport headers={headers} name={pack ? "packs" : "offers"} rows={items.map(values)} />
        </>
      }
    >
      {items.length ? (
        <>
          <OfferRows row={product} items={page.visible} open={open} />
          <Pages {...page.controls}>
            <span>
              {pack ? "الرصيد المشترك" : "الوحدات المتاحة"} {product.available}
            </span>
          </Pages>
        </>
      ) : (
        <EmptyState>{pack ? "لا متغيرات باكيت مسجلة" : "لا عروض فرعية مطابقة"}</EmptyState>
      )}
    </Panel>
  );
}
function ProductHistory({ id }: { id: string }) {
  const history = useSource("activity-" + id, () =>
    supabase
      .from("mother_activity")
      .select("*")
      .eq("mother_id", id)
      .order("created_at", { ascending: false })
      .order("id"),
  );
  const ledger = useSource("ledger-" + id, () =>
    supabase
      .from("mother_stock_ledger")
      .select(
        "id,created_at,reason,event,delta_on_hand,delta_reserved,on_hand_after,reserved_after,actor_id",
      )
      .eq("mother_id", id)
      .order("id", { ascending: false }),
  );
  const events = [
    ...(history.data ?? [])
      .filter((h) => !["reserve", "release", "ship", "restock", "correction"].includes(h.event))
      .map((h) => ({
        key: "a" + h.id,
        date: h.created_at,
        actor: h.actor_id,
        event: h.event,
        detail: h.detail,
        qty: null,
        held: null,
      })),
    ...(ledger.data ?? []).map((h) => ({
      key: "s" + h.id,
      date: h.created_at,
      actor: h.actor_id,
      event: h.event,
      detail: h.reason,
      qty: h.on_hand_after,
      held: h.reserved_after,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const page = usePages(events, id, 8);
  const labels = {
    reserve: "حجز",
    release: "تحرير حجز",
    ship: "شحن",
    restock: "مرتجع",
    correction: "تصحيح",
    create: "إنشاء",
    edit: "تعديل",
    link: "ربط",
    detach: "فك ارتباط",
    pause: "حالة العرض",
    status: "الحالة",
    barcode: "إكمال الباركود",
    transfer_out: "نقل إلى",
    detached_from: "فك من",
    bundle: "ربط مكوّن",
    unbundle_part: "فك مكوّن",
    purchase: "توريد",
    stocktake: "جرد",
    move: "نقل",
  };
  return (
    <Panel title="سجل حركة الأمية" icon={History}>
      <SourceHealth sources={[history, ledger]} />
      {history.data &&
        ledger.data &&
        (events.length ? (
          <>
            <div className="scroller">
              <table className="data">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>الحركة</th>
                    <th>البيان</th>
                    <th>الرصيد</th>
                    <th>المحجوز</th>
                    <th>المنفّذ</th>
                  </tr>
                </thead>
                <tbody>
                  {page.visible.map((e) => (
                    <tr key={e.key}>
                      <td>{localDate(e.date, true)}</td>
                      <td>{labelOf(e.event, labels)}</td>
                      <td>{e.detail}</td>
                      <td>{e.qty ?? "—"}</td>
                      <td>{e.held ?? "—"}</td>
                      <td>
                        <bdi title={e.actor ?? ""}>{e.actor?.slice(-8) ?? "النظام"}</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pages {...page.controls} />
          </>
        ) : (
          <EmptyState>لا حركات مسجلة بعد</EmptyState>
        ))}
    </Panel>
  );
}
export function ProductCard({
  product,
  catalog,
  open,
  salesReady,
  incomeReady,
}: {
  product: Product;
  catalog: Catalog;
  open: Open;
  salesReady: boolean;
  incomeReady: boolean;
}) {
  const { m, flags, aggregate, cover, reasons, financials } = product;
  const { data: me } = useMe();
  const canShowIncome = canReport(me?.companies, m.organization_id);
  const { canEdit, allowed } = usePermissions();
  const parts = catalog.components(m),
    parents = catalog.parents.get(m.id) ?? [];
  const f = useFilters();
  const [editing, edit] = useState(false);
  const [version, reset] = useState(0);
  const close = () => {
    edit(false);
    reset((n) => n + 1);
  };
  const bottleneck = parts
    .map((p) => ({ component: catalog.byId.get(p.component_mother_id), needed: p.qty_per_unit }))
    .find(
      ({ component, needed }) =>
        component &&
        (component.status === "active" ? Math.floor(catalog.quantity(component) / needed) : 0) ===
          product.available,
    );
  const salesVisible = salesReady && allowed("الطلبات");
  const [snap, freeze] = useState(product);
  const begin = () => {
    freeze(product);
    edit(true);
  };
  return (
    <>
      <Panel
        title="البيانات الأساسية للمنتج الرئيسي"
        icon={Package}
        tools={
          <>
            <Pill color="blue" dot={false}>
              رقم المنصة <bdi>{m.platform_code}</bdi>
            </Pill>
            <ProductStatus row={product} />
            <IconBtn title="خيارات الأمية" onClick={() => open({ action: "menu", product })}>
              <Ellipsis />
            </IconBtn>
            {canEdit &&
              (editing ? (
                <>
                  <Btn type="submit" form="mother-main" variant="primary">
                    <Check size={18} />
                    حفظ التغييرات
                  </Btn>
                  <Btn onClick={close}>إلغاء</Btn>
                </>
              ) : (
                <Btn variant="primary" onClick={begin}>
                  <PenLine size={17} />
                  تعديل البيانات
                </Btn>
              ))}
          </>
        }
      >
        <div className="pad">
          <ProductForm
            key={`${version}-${editing ? "edit" : m.updated_at}`}
            product={editing ? snap : product}
            close={close}
            formId="mother-main"
            standalone={false}
            locked={!editing}
          />
          <div className="line-up product-end">
            <Jump className="text-btn" href={f.href({ item: "" })}>
              العودة إلى المنتجات
            </Jump>
            <span className="muted">آخر تحديث {localDate(m.updated_at, true)}</span>
          </div>
        </div>
      </Panel>
      {flags["bundle"] && (
        <Panel
          title="المكوّنات الأساسية للمجمعة الأم"
          hint="الكميات المحسوبة تراعي عدد القطع المطلوبة لكل مكوّن"
          icon={Layers3}
          className="bundle-panel"
          tools={
            canEdit && (
              <Btn onClick={() => open({ action: "bundle", product })}>
                <Plus size={15} />
                ربط مكوّن
              </Btn>
            )
          }
        >
          <div className="parts-grid pad">
            {parts.map((p) => {
              const child = catalog.byId.get(p.component_mother_id);
              return child ? (
                <div className="panel part" key={child.id}>
                  <Jump href={"/mothers?item=" + child.id} className="item-cell">
                    <div>
                      <b>{child.name}</b>
                      <small className="muted">
                        <bdi>{child.platform_code}</bdi> · {p.qty_per_unit} لكل مجموعة
                      </small>
                      <span>المتاح {catalog.quantity(child)}</span>
                    </div>
                    <Thumb size={48} src={child.image_url} />
                  </Jump>
                  {canEdit && (
                    <div className="line-up">
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => open({ action: "bundle", product, part: child })}
                      >
                        تعديل العدد
                      </button>
                      {parts.length > 1 && (
                        <button
                          type="button"
                          className="text-btn"
                          onClick={() => open({ action: "unbundle_part", product, part: child })}
                        >
                          فك المكوّن
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : null;
            })}
            <div className="panel part total-part">
              الكمية المتاحة للمجمعة<b>{product.available} وحدة</b>
              {bottleneck?.component && (
                <small>المكوّن المحدِّد للكمية · {bottleneck.component.name}</small>
              )}
            </div>
          </div>
        </Panel>
      )}
      {reasons.length > 0 && (
        <Notice
          color={flags["red"] ? "red" : "amber"}
          action={
            !flags["bundle"] && allowed("التجار") ? (
              <Jump href={"/traders?mother=" + m.id} className="control">
                سعر الشراء والتاجر
              </Jump>
            ) : null
          }
        >
          <strong>لازم مراجعة</strong>
          <p>{reasons.join(" · ")}</p>
        </Notice>
      )}
      <OfferPanel product={product} pack={false} open={open} />
      <OfferPanel product={product} pack open={open} />
      {!!parents.length && (
        <Panel title="بنادل مربوطة بهذا المكوّن" icon={Link2}>
          <div className="pad controls">
            {parents.map((p) => {
              const linked = catalog.byId.get(p.composite_mother_id);
              return linked ? (
                <Jump key={linked.id} href={"/mothers?item=" + linked.id} className="control">
                  {linked.name} · {linked.platform_code} × {p.qty_per_unit}
                </Jump>
              ) : null;
            })}
          </div>
        </Panel>
      )}
      <Panel title="أداء الأمية خلال 30 يومًا" icon={ChartLine}>
        <div className="performance pad">
          <span>
            الكمية المباعة{" "}
            <b>{salesVisible ? (aggregate ? (aggregate.pieces ?? "غير مثبت") : 0) : "—"}</b>
          </span>
          <span>
            أيام كفاية المخزون <b>{salesVisible ? (cover ?? "—") : "—"}</b>
          </span>
          {allowed("المالية") && salesVisible && canShowIncome && (
            <>
              <span>
                إجمالي المبيعات{" "}
                <bdi>{incomeReady ? euro(financials ? financials.amount : 0) : "—"}</bdi>
              </span>
              <span>
                الربح والخسارة{" "}
                <bdi>{incomeReady ? euro(financials ? financials.profit : 0) : "—"}</bdi>
              </span>
              <Jump href={"/finance?period=month30&mother=" + m.id} className="text-btn">
                عرض التقرير
              </Jump>
            </>
          )}
        </div>
      </Panel>
      <ProductHistory id={m.id} />
    </>
  );
}
