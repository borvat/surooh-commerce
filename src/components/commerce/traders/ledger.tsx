import { useState } from "react";
import { toast } from "sonner";
import {
  CalendarCheck,
  ClipboardList,
  CreditCard,
  ExternalLink,
  FilePlus2,
  FileText,
  Paperclip,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { valueOf } from "@/lib/commerce-queries";
import { euro, localDate, type Catalog } from "@/lib/commerce";
import { civilDay } from "@/lib/order-view";
import {
  billLines,
  purchaseMessage,
  type Bill,
  type Payment,
  type Purchase,
  type Supplier,
} from "@/lib/suppliers";
import { Btn, EmptyState, IconBtn, Modal, Notice, Pages, Panel, Pill } from "../kit";
import { download, usePages } from "../ui-tools";
import type { VendorAction } from "./forms";

async function attachment(b: Bill) {
  try {
    const row = await valueOf<{ data_url: string }>(
      supabase.from("supplier_attachments").select("data_url").eq("invoice_id", b.id).single(),
    );
    if (!row) throw new Error();
    const url = row.data_url;
    const mime = url.slice(5, url.indexOf(";"));
    const ext: Record<string, string> = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "text/csv": "csv",
      "application/pdf": "pdf",
    };
    if (!ext[mime]) throw new Error();
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
    download("invoice-" + b.id + "." + ext[mime], bytes, mime);
  } catch {
    toast.error("تعذر تنزيل المرفق");
  }
}
export function SupplyLedger({
  v,
  orders,
  bills,
  payments,
  catalog,
  act,
  purchase,
  record,
  canRead,
}: {
  v: Supplier;
  orders: Purchase[];
  bills: Bill[];
  payments: Payment[];
  catalog: Catalog;
  act: (v: VendorAction) => void;
  purchase: boolean;
  record: boolean;
  canRead: boolean;
}) {
  const [view, setView] = useState<"invoices" | "orders" | "payments">("invoices");
  const [draft, setDraft] = useState<Purchase>();
  const [invoice, inspect] = useState<Bill>();
  const unpaid = bills.filter((b) => b.paid_cents < b.total_cents);
  const today = civilDay(new Date().toISOString());
  const purchases = usePages(orders, v.id, 6),
    invoices = usePages(bills, v.id, 6),
    paid = usePages(payments, v.id, 6);
  const overdue = unpaid.filter((b) => b.due_date && b.due_date < today);
  return (
    <>
      {overdue.length > 0 && (
        <Notice
          color="amber"
          icon={CalendarCheck}
          action={<Btn onClick={() => setView("invoices")}>عرض الفواتير</Btn>}
        >
          فاتت مواعيد استحقاق {overdue.length} من الفواتير وتبقى{" "}
          {euro(overdue.reduce((sum, b) => sum + b.total_cents - b.paid_cents, 0))}
        </Notice>
      )}
      <Panel
        title="المشتريات والدفعات"
        icon={ClipboardList}
        tools={
          record && (
            <Btn onClick={() => act({ mode: "invoice" })} variant="primary">
              <FilePlus2 size={16} />
              فاتورة تاجر
            </Btn>
          )
        }
      >
        <div className="chips pad">
          <button aria-pressed={view === "invoices"} onClick={() => setView("invoices")}>
            الفواتير {bills.length}
          </button>
          <button aria-pressed={view === "orders"} onClick={() => setView("orders")}>
            طلبات الشراء {orders.length}
          </button>
          <button aria-pressed={view === "payments"} onClick={() => setView("payments")}>
            سجل الدفعات {payments.length}
          </button>
        </div>
        {view === "invoices" &&
          (bills.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {[
                        "الفاتورة",
                        "الاستحقاق",
                        "الإجمالي",
                        "المدفوع",
                        "المتبقي",
                        "الاستلام",
                        "إجراءات",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.visible.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <button className="text-btn" onClick={() => inspect(b)}>
                            {b.invoice_number}
                          </button>
                        </td>
                        <td className={overdue.includes(b) ? "bad" : ""}>{b.due_date ?? "—"}</td>
                        <td>{euro(b.total_cents)}</td>
                        <td>{euro(b.paid_cents)}</td>
                        <td>{euro(b.total_cents - b.paid_cents)}</td>
                        <td>
                          {b.received_at ? (
                            <Pill color="green">مستلم</Pill>
                          ) : purchase && billLines(b).length > 0 ? (
                            <Btn onClick={() => act({ mode: "receive", bill: b })}>
                              تأكيد الاستلام
                            </Btn>
                          ) : (
                            <Pill>بانتظار الاستلام</Pill>
                          )}
                        </td>
                        <td>
                          <div className="controls">
                            {b.paid_cents < b.total_cents && record && (
                              <Btn onClick={() => act({ mode: "payment", bill: b })}>
                                <CreditCard size={16} />
                                تسجيل دفعة
                              </Btn>
                            )}
                            {canRead && b.file_name && (
                              <IconBtn title="تنزيل المرفق" onClick={() => void attachment(b)}>
                                <Paperclip size={17} />
                              </IconBtn>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pages {...invoices.controls} />
            </>
          ) : (
            <EmptyState>لا توجد فواتير مسجّلة لهذا التاجر.</EmptyState>
          ))}
        {view === "orders" &&
          (orders.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {[
                        "المرجع",
                        "المنتج",
                        "الكمية",
                        "الإجمالي",
                        "موعد التسليم",
                        "الحالة",
                        "إجراءات",
                      ].map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {purchases.visible.map((o) => {
                      const bill = bills.find((x) => x.purchase_id === o.id);
                      return (
                        <tr key={o.id}>
                          <td>{o.reference}</td>
                          <td>{catalog.byId.get(o.mother_id ?? "")?.name}</td>
                          <td>{o.quantity}</td>
                          <td>{euro((o.quantity ?? 0) * (o.unit_price_cents ?? 0))}</td>
                          <td>{o.expected_at ?? "—"}</td>
                          <td>
                            <Pill color={bill?.received_at ? "green" : "amber"}>
                              {bill?.received_at
                                ? "مستلم"
                                : bill
                                  ? "بانتظار الاستلام"
                                  : o.emailed_at
                                    ? "أُرسل"
                                    : "غير مرسل"}
                            </Pill>
                          </td>
                          <td>
                            <div className="controls">
                              <Btn onClick={() => setDraft(o)}>
                                <FileText size={16} />
                                مراجعة الطلب
                              </Btn>
                              {record && !bill && o.status === "draft" && (
                                <Btn onClick={() => act({ mode: "invoice", po: o })}>
                                  ربط فاتورة
                                </Btn>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pages {...purchases.controls} />
            </>
          ) : (
            <EmptyState>لا توجد طلبات شراء لهذا التاجر.</EmptyState>
          ))}
        {view === "payments" &&
          (payments.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>الفاتورة</th>
                      <th>الدفعة</th>
                      <th>الملاحظة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paid.visible.map((p) => (
                      <tr key={p.id}>
                        <td>{p.paid_at}</td>
                        <td>{bills.find((b) => b.id === p.invoice_id)?.invoice_number ?? "—"}</td>
                        <td>{euro(p.amount_cents)}</td>
                        <td>{p.note ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pages {...paid.controls} />
            </>
          ) : (
            <EmptyState>لم تُسجّل دفعات بعد.</EmptyState>
          ))}
      </Panel>
      <small className="muted">
        الاستيراد من البريد متوقف. ارفع الفاتورة محليًا وثبّت البنود لمطابقتها مع منتجات التاجر.
      </small>
      {invoice && (
        <Modal title={"فاتورة " + invoice.invoice_number} open close={() => inspect(undefined)}>
          <div className="stack">
            <div>
              {v.name} · {localDate(invoice.created_at)}
            </div>
            {billLines(invoice).map((l) => (
              <div key={l.mother_id} className="toolbar">
                <b>{l.name}</b>
                <span>
                  {l.quantity} × {euro(l.unit_price_cents)}
                </span>
              </div>
            ))}
            <b>الإجمالي · {euro(invoice.total_cents)}</b>
            {canRead && invoice.file_name && (
              <Btn onClick={() => void attachment(invoice)}>
                <Paperclip size={16} />
                {invoice.file_name}
              </Btn>
            )}
          </div>
        </Modal>
      )}
      {draft && (
        <Modal title="مراجعة طلب الشراء" open close={() => setDraft(undefined)}>
          <div className="stack">
            <div>
              إلى · <bdi>{v.email ?? "البريد غير متوفر"}</bdi>
            </div>
            <p style={{ whiteSpace: "pre-line" }}>
              {purchaseMessage(draft, v, catalog.byId.get(draft.mother_id ?? ""))}
            </p>
            <Notice color="amber">الإرسال متوقف حتى اعتماد النص والمستلم.</Notice>
            <Btn
              onClick={() =>
                download(
                  "order-" + draft.id + ".txt",
                  purchaseMessage(draft, v, catalog.byId.get(draft.mother_id ?? "")),
                  "text/plain;charset=utf-8",
                )
              }
            >
              <ExternalLink size={16} />
              تنزيل مسودة الطلب
            </Btn>
          </div>
        </Modal>
      )}
    </>
  );
}
