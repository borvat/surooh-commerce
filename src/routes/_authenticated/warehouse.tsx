import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { CARRIERS, FakeShippingAdapter } from "@/lib/warehouse";
import { useFilters, labelOf } from "@/lib/commerce-ui";
import { useMe, usePermissions } from "@/lib/auth";
import { useSource } from "@/lib/commerce-queries";
import { euro, localDate } from "@/lib/commerce";
import { Stockroom } from "@/components/commerce/stockroom";
import { ComponentStation } from "@/components/commerce/stockroom/component-station";
import {
  Btn,
  EmptyState,
  Jump,
  Notice,
  Pages,
  Panel,
  SourceHealth,
} from "@/components/commerce/kit";
import { usePages } from "@/components/commerce/ui-tools";

export const Route = createFileRoute("/_authenticated/warehouse")({
  head: () => ({ meta: [{ title: "المستودع · سروح كومرسي" }] }),
  component: WarehouseRoute,
});
function WarehouseRoute() {
  const { get } = useFilters();
  return get("section") === "components" ? <WarehousePage /> : <Stockroom />;
}

const labels: Record<string, string> = {
  open: "مفتوح",
  cancelled: "ملغي",
  confirmed: "مؤكّد",
  delivered: "تم التسليم",
  draft: "مسودة",
  received: "مستلم",
  sent: "مرسل",
  completed: "مكتمل",
  processing: "قيد التجهيز",
  dispatched: "أُرسل",
  pending: "قيد الانتظار",
  shipped: "تم الشحن",
  returned: "مرتجع",
  fulfilled: "مكتمل",
  partial: "جزئي",
  packed: "مغلّف",
  reserved: "محجوز",
  created: "جديد",
  new: "جديد",
  approved: "مقبول",
  awaiting_shipment: "بانتظار الشحن",
  aisle: "ممر",
  shelf: "رف",
  bin: "خانة",
  rack: "حامل",
  zone: "منطقة",
  location: "موقع",
  returns: "مرتجعات",
  receiving: "استلام",
  picking: "التقاط",
};
function SectionTable<T>({
  head,
  rows,
  cells,
  rowKey,
  empty,
}: {
  head: string[];
  rows: T[] | undefined;
  cells: (row: T) => ReactNode[];
  rowKey: (row: T) => string | null;
  empty: string;
}) {
  const pager = usePages(rows ?? [], head.join("/"), 15);
  if (!rows) return null;
  if (!rows.length) return <EmptyState>{empty}</EmptyState>;
  return (
    <>
      <div className="scroller">
        <table className="data">
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pager.visible.map((r) => (
              <tr key={rowKey(r)}>
                {cells(r).map((value, j) => (
                  <td key={head[j]}>{value ?? "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pages {...pager.controls} />
    </>
  );
}
async function testFakeLabel() {
  const adapter = new FakeShippingAdapter();
  const r = await adapter.createShipment({
    order_id: "test",
    carrier: "postnl",
    idempotency_key: `ui-test-${Date.now()}`,
  });
  toast.success(`محاكاة محلية فقط · ${r.tracking_code}`);
}

function WarehousePage() {
  const filters = useFilters();
  const { data: me } = useMe();
  const org = me?.orgId ?? "";
  const { allowed } = usePermissions();
  const tabs = [
    ["locations", "المواقع", "المستودع"],
    ["receipts", "استلام المشتريات", "التجار"],
    ["queue", "قائمة الطلبات", "الطلبات"],
    ["scan", "الالتقاط والتغليف", "الطلبات"],
    ["shipments", "الشحن", "الطلبات"],
    ["returns", "المرتجعات", "الطلبات"],
    ["reorder", "إعادة الطلب", "المستودع"],
  ] as const;
  const visible = tabs.filter((t) => allowed(t[2]));
  const tab = visible.find((t) => t[0] === filters.get("tab", "locations"));
  const active = tab?.[0];
  const locations = useSource(
    "component-places",
    () =>
      supabase
        .from("warehouse_locations")
        .select("id,code,kind,name,barcode,active")
        .eq("organization_id", org)
        .order("code")
        .order("id"),
    active === "locations",
  );
  const purchases = useSource(
    "component-purchases",
    () =>
      supabase
        .from("purchase_orders")
        .select("id,reference,status,expected_at,currency")
        .eq("organization_id", org)
        .order("created_at", { ascending: false })
        .order("id"),
    active === "receipts",
  );
  const queue = useSource(
    "component-orders",
    () =>
      supabase
        .from("orders")
        .select("id,order_number,status,ship_country,assigned_carrier,queue_priority")
        .eq("organization_id", org)
        .order("queue_priority")
        .order("id"),
    active === "queue",
  );
  const shipments = useSource(
    "component-shipments",
    () =>
      supabase
        .from("shipments")
        .select("id,carrier,status,provider,tracking_code")
        .eq("organization_id", org)
        .order("created_at", { ascending: false })
        .order("id"),
    active === "shipments",
  );
  const returns = useSource(
    "component-returns",
    () =>
      supabase
        .from("returns")
        .select("id,status,reason,refund_cents,refund_state")
        .eq("organization_id", org)
        .order("created_at", { ascending: false })
        .order("id"),
    active === "returns",
  );
  const reorder = useSource(
    "component-reorder",
    () =>
      supabase
        .from("v_reorder_suggestions")
        .select("component_id,sku,name,available,safety_stock,suggested_qty")
        .eq("organization_id", org)
        .order("suggested_qty", { ascending: false })
        .order("component_id"),
    active === "reorder",
  );
  const current = {
    locations,
    receipts: purchases,
    queue,
    shipments,
    returns,
    reorder,
    scan: null,
  }[active ?? "scan"];
  return (
    <div className="stack">
      <div className="toolbar">
        <h2 className="subtitle">عمليات المكوّنات</h2>
        <div className="controls">
          <Jump className="control secondary" href="/warehouse">
            العودة إلى المستودع
          </Jump>
          <Jump className="control primary" href="/warehouse?section=count">
            جرد وباركود
          </Jump>
        </div>
      </div>
      <nav className="chips" aria-label="عمليات المكوّنات">
        {visible.map(([id, label]) => (
          <Btn
            key={id}
            aria-pressed={id === active}
            variant={id === active ? "primary" : "secondary"}
            onClick={() => filters.update({ tab: id, pick: "", step: "" }, false)}
          >
            {label}
          </Btn>
        ))}
      </nav>
      {!tab ? (
        <EmptyState>هذه العملية غير متاحة لصلاحيات الحساب.</EmptyState>
      ) : active === "scan" ? (
        <ComponentStation />
      ) : (
        <Panel title={tab[1]}>
          {current && <SourceHealth sources={[current]} />}
          {active === "locations" && (
            <SectionTable
              head={["الرمز", "النوع", "الاسم", "الباركود", "الحالة"]}
              rows={locations.data}
              rowKey={(r) => r.id}
              cells={(r) => [
                r.code,
                labelOf(r.kind, labels),
                r.name,
                r.barcode,
                r.active ? "نشط" : "موقوف",
              ]}
              empty="لا توجد مواقع بعد."
            />
          )}
          {active === "receipts" && (
            <SectionTable
              head={["المرجع", "الحالة", "الموعد المتوقع", "العملة"]}
              rows={purchases.data}
              rowKey={(r) => r.id}
              cells={(r) => [
                r.reference,
                labelOf(r.status, labels),
                localDate(r.expected_at),
                r.currency,
              ]}
              empty="لا توجد طلبات شراء."
            />
          )}
          {active === "queue" && (
            <SectionTable
              head={["الطلب", "الحالة", "الدولة", "الناقل", "الأولوية"]}
              rows={queue.data}
              rowKey={(r) => r.id}
              cells={(r) => [
                r.order_number,
                labelOf(r.status, labels),
                r.ship_country,
                r.assigned_carrier,
                r.queue_priority,
              ]}
              empty="لا توجد طلبات مكوّنات."
            />
          )}
          {active === "shipments" && (
            <>
              <Notice action={<Btn onClick={testFakeLabel}>محاكاة ملصق</Btn>}>
                محاكاة محلية لشركات الشحن فقط · {CARRIERS.map((c) => c.label).join("، ")}. لا تُرسل
                أي شحنة.
              </Notice>
              <SectionTable
                head={["الناقل", "الحالة", "المزوّد", "التتبّع"]}
                rows={shipments.data}
                rowKey={(r) => r.id}
                cells={(r) => [r.carrier, labelOf(r.status, labels), r.provider, r.tracking_code]}
                empty="لا توجد شحنات مكوّنات."
              />
            </>
          )}
          {active === "returns" && (
            <SectionTable
              head={["الحالة", "السبب", "المبلغ المسترد", "حالة الاسترداد"]}
              rows={returns.data}
              rowKey={(r) => r.id}
              cells={(r) => [
                labelOf(r.status, labels),
                r.reason,
                r.refund_cents == null ? "—" : euro(r.refund_cents),
                labelOf(r.refund_state, labels),
              ]}
              empty="لا توجد مرتجعات مكوّنات."
            />
          )}
          {active === "reorder" && (
            <SectionTable
              head={["SKU", "الاسم", "المتاح", "مخزون الأمان", "المقترح"]}
              rows={reorder.data}
              rowKey={(r) => r.component_id}
              cells={(r) => [r.sku, r.name, r.available, r.safety_stock, r.suggested_qty]}
              empty="لا توجد توصيات لإعادة الطلب."
            />
          )}
        </Panel>
      )}
    </div>
  );
}
