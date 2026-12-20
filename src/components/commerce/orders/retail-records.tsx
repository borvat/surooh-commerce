import { useServerFn } from "@tanstack/react-start";
import { readShipmentLabel } from "@/lib/bol.functions";
import { toast } from "sonner";
import { useState } from "react";
import { PackageCheck } from "lucide-react";
import { useChange, useSource, valueOf } from "@/lib/commerce-queries";
import { usePermissions } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { euro, localDate, type RecordRow, type Channel } from "@/lib/commerce";
import { returnView, shipmentView } from "@/lib/order-view";
import { Btn, EmptyState, Jump, Modal, Notice, Pages, Panel, Pill, SourceHealth } from "../kit";
import { download, usePages } from "../ui-tools";
type Entry = ReturnType<typeof returnView>[number];
export function RetailRecords({
  orders,
  shipments,
  returnId,
  channels,
}: {
  channels: Channel[] | undefined;
  returnId?: string;
  orders: RecordRow[] | undefined;
  shipments: RecordRow[] | undefined;
}) {
  const { allowed, canOperate } = usePermissions();
  const getLabel = useServerFn(readShipmentLabel);
  const [fetching, mark] = useState(false);
  const label = async (id: string) => {
    mark(true);
    try {
      const result = await getLabel({ data: { recordId: id } });
      download(
        "shipping-label-" + id + ".pdf",
        Uint8Array.from(atob(result.pdf), (c) => c.charCodeAt(0)),
        "application/pdf",
      );
    } catch {
      toast.error("تعذّر تحميل الملصق الموجود من القناة");
    } finally {
      mark(false);
    }
  };
  const returns = useSource("return-rows", () =>
    supabase.from("bol_readonly_records").select("*").eq("kind", "return").order("id"),
  );
  const inspections = useSource("inspections", () =>
    supabase.from("return_inspections").select("*").order("id"),
  );
  const invoices = useSource(
    "retail-invoices",
    () => supabase.from("bol_readonly_records").select("*").eq("kind", "invoice").order("id"),
    allowed("المالية"),
  );
  const [kind, select] = useState(returnId ? "return" : "order");
  const [entry, choose] = useState<Entry | null>(null);
  const [outcome, setOutcome] = useState("");
  const change = useChange();
  const lists: Record<string, RecordRow[] | undefined> = {
    order: orders,
    shipment: shipments,
    return: returns.data,
    invoice: invoices.data,
  };
  const verified = (id: string) =>
    channels
      ?.filter(
        (c) =>
          c.provider === "bol" &&
          !c.is_demo &&
          (c.status === "connected" || c.status === "paused" || c.last_order_sync_at),
      )
      .every((c) =>
        id === "order"
          ? !!c.last_order_sync_at
          : !!(c.sync_sources as Record<string, unknown> | null)?.[id + "s"],
      );
  const labels: Record<string, string> = {
    order: "طلبات bol",
    shipment: "الشحنات وملصقات VVB",
    return: "المرتجعات",
    invoice: "فواتير bol",
  };
  const rows = [...(lists[kind] ?? [])]
    .filter((r) => !returnId || kind !== "return" || r.id === returnId)
    .sort((a, b) => (b.occurred_at ?? b.synced_at).localeCompare(a.occurred_at ?? a.synced_at));
  const page = usePages(rows, kind, 6);
  const close = () => {
    choose(null);
    setOutcome("");
  };
  const inspect = () =>
    change.run(async () => {
      await valueOf(
        supabase.rpc("inspect_retail_return", {
          _record: entry!.record.id,
          _item: entry!.key,
          _outcome: outcome,
        }),
      );
      close();
    }, "تم تسجيل نتيجة الفحص");
  return (
    <Panel
      title="bol · قراءة فقط"
      icon={PackageCheck}
      hint="المعلومات الواردة من القناة وآخر وقت للقراءة"
    >
      <div className="pad stack">
        <SourceHealth sources={[returns, inspections, invoices]} />
        <div className="chips">
          {Object.entries(labels)
            .filter(([id]) => id !== "invoice" || allowed("المالية"))
            .map(([id, title]) => (
              <button type="button" key={id} onClick={() => select(id)} aria-pressed={kind === id}>
                {title}
                <b>{lists[id]?.length || (lists[id] && verified(id) ? 0 : "—")}</b>
              </button>
            ))}
        </div>
        {kind === "shipment" && (
          <Notice>
            تظهر بيانات الشحنة والتتبع عند ورودها. أسعار VVB غير مثبتة، وSendcloud غير مربوط.
          </Notice>
        )}
        {kind === "return" && (
          <Notice>يُعتمد الفحص بعد وصول المرتجع فقط. لا تُرسل النتيجة إلى القناة.</Notice>
        )}
        {kind === "invoice" && (
          <Jump href="/finance?section=bol" className="text-btn">
            عرض وتصدير فواتير bol
          </Jump>
        )}
      </div>
      {rows.length ? (
        <>
          <div className="scroller">
            <table className="data">
              <thead>
                <tr>
                  <th>المرجع</th>
                  <th>الحالة أو التتبع</th>
                  <th>القيمة</th>
                  <th>التاريخ</th>
                  <th>آخر مزامنة</th>
                  <th>التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {page.visible.map((row) => {
                  const shipment = shipmentView(row),
                    entries = returnView(row);
                  return (
                    <tr key={row.id}>
                      <td>
                        <bdi>{row.external_id}</bdi>
                      </td>
                      <td>
                        {kind === "shipment"
                          ? (shipment.tracking ?? "بلا كود شحن")
                          : ({
                              OPEN: "مفتوح",
                              SHIPPED: "تم الشحن",
                              CANCELLED: "ملغي",
                              open: "مفتوح",
                              handled: "تمت المعالجة",
                            }[row.status ?? ""] ??
                            row.status ??
                            "—")}
                      </td>
                      <td>
                        <bdi>{euro(row.amount_cents)}</bdi>
                      </td>
                      <td>{localDate(row.occurred_at)}</td>
                      <td>{localDate(row.synced_at, true)}</td>
                      <td>
                        {kind === "order" ? (
                          <Jump
                            className="text-btn"
                            href={
                              "/orders?item=" +
                              encodeURIComponent(row.channel_id + ":" + row.external_id)
                            }
                          >
                            عرض الطلب
                          </Jump>
                        ) : kind === "return" ? (
                          entries.length ? (
                            entries.map((item, i) => {
                              const checked = inspections.data?.find(
                                (x) => x.record_id === row.id && x.return_item === item.key,
                              );
                              return (
                                <div key={i} className="controls">
                                  <bdi>{item.code || item.ref || "—"}</bdi>
                                  {checked ? (
                                    <Pill color="green">
                                      {checked.outcome === "restock" ? "عاد للمخزون" : "إتلاف"}
                                    </Pill>
                                  ) : !item.key || !item.qty ? (
                                    "بيانات ناقصة"
                                  ) : ["FBB", "LVB"].includes(item.method ?? "") ? (
                                    "في عهدة المنصة"
                                  ) : canOperate ? (
                                    <Btn onClick={() => choose(item)} className="tight">
                                      فحص عند الوصول
                                    </Btn>
                                  ) : (
                                    "بانتظار الفحص"
                                  )}
                                </div>
                              );
                            })
                          ) : (
                            "بانتظار تفاصيل البنود"
                          )
                        ) : kind === "shipment" ? (
                          <div className="controls">
                            {shipment.carrier}
                            {shipment.ref ? (
                              <Jump
                                className="text-btn"
                                href={
                                  "/orders?item=" +
                                  encodeURIComponent(row.channel_id + ":" + shipment.ref)
                                }
                              >
                                {shipment.ref}
                              </Jump>
                            ) : (
                              <bdi>{shipment.reference ?? "—"}</bdi>
                            )}
                            {shipment.label ? (
                              canOperate && import.meta.env["VITE_ISOLATED_DEMO"] !== "true" ? (
                                <Btn
                                  className="tight"
                                  onClick={() => void label(row.id)}
                                  disabled={fetching}
                                >
                                  تنزيل الملصق
                                </Btn>
                              ) : (
                                <Pill>رقم الملصق {shipment.label}</Pill>
                              )
                            ) : (
                              <small className="muted">الملصق غير مثبت</small>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pages {...page.controls} />
        </>
      ) : (
        <EmptyState>
          {lists[kind] && verified(kind)
            ? `لا سجلات محفوظة في ${labels[kind]}`
            : "بانتظار قراءة مؤكدة من القناة"}
        </EmptyState>
      )}
      <Modal open={!!entry} close={close} title="فحص المرتجع عند الوصول">
        <b>
          {entry?.title} · {entry?.code}
        </b>
        <p>
          طلب {entry?.ref} · الكمية {entry?.qty} · {entry?.reason}
        </p>
        <div className="picker">
          {[
            ["restock", "صالح · إعادة إلى المخزون"],
            ["dispose", "غير صالح · تسجيل إتلاف"],
          ].map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="outcome" onChange={() => setOutcome(value!)} />
              {label}
            </label>
          ))}
        </div>
        <Btn variant="primary" onClick={inspect} disabled={!outcome || change.pending}>
          اعتماد الفحص
        </Btn>
      </Modal>
    </Panel>
  );
}
