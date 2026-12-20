import { useState } from "react";
import { Download, FileText, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSource } from "@/lib/commerce-queries";
import { useMe } from "@/lib/auth";
import { euro, localDate, type Channel, type Sale } from "@/lib/commerce";
import { useFilters } from "@/lib/commerce-ui";
import { invoiceSourceTime, amountCell } from "@/lib/finance-report";
import {
  Btn,
  EmptyState,
  FileExport,
  Jump,
  Notice,
  Pages,
  Panel,
  Pill,
  SearchBox,
  SourceHealth,
} from "../kit";
import { download, usePages } from "../ui-tools";
export function Invoices({
  org,
  channels,
  channel,
  sales,
}: {
  sales: Sale[];
  org: string;
  channels: Channel[];
  channel: string;
}) {
  const { data: me } = useMe(),
    f = useFilters(),
    [busy, set] = useState(false);
  const requested = useSource("requested-invoices", () =>
    supabase.from("retail_invoice_requests").select("*").order("channel_id").order("shipment_id"),
  );
  const issued = useSource("seller-docs", () =>
    supabase
      .from("seller_documents")
      .select(
        "id,organization_id,channel_id,order_reference,document_no,kind,amount_cents,draft,created_at,original_id",
      )
      .order("created_at", { ascending: false })
      .order("id"),
  );
  const archived = useSource("legacy-invoices", () =>
    supabase.from("vat_invoices").select("*").order("created_at", { ascending: false }).order("id"),
  );
  const retail = useSource("retail-invoices", () =>
    supabase.from("bol_readonly_records").select("*").eq("kind", "invoice").order("id"),
  );
  const q = f.get("invoice").trim().toLowerCase(),
    scope = f.get("kind", "issued");
  const company = (id: string) => me?.companies.find((c) => c.id === id)?.name ?? "—";
  const visible = (id: string, ref: string) =>
    (!org || org === id) && (!q || [company(id), ref].join(" ").toLowerCase().includes(q));
  const docs = (issued.data ?? []).filter(
    (d) =>
      visible(d.organization_id, d.document_no + " " + d.order_reference) &&
      (!channel || (d.channel_id ?? "manual") === channel || (channel === "bol" && !!d.channel_id)),
  );
  const issuedOrders = new Set(
    (issued.data ?? [])
      .filter((d) => d.kind === "invoice" && d.channel_id)
      .map((d) => d.channel_id + ":" + d.order_reference),
  );
  const pending = issued.data
    ? sales.filter(
        (o) =>
          o.active &&
          o.source === "bol" &&
          visible(o.org, o.ref) &&
          ["review", "applied", "external"].includes(o.record?.inventory_status ?? "") &&
          !issuedOrders.has(o.id),
      )
    : [];
  const old = (archived.data ?? []).filter((d) => visible(d.organization_id, d.number));
  const stores = channels.filter(
    (c) =>
      c.provider === "bol" &&
      (c.status === "connected" || c.status === "paused" || !!c.last_order_sync_at) &&
      !c.is_demo &&
      (!org || c.organization_id === org) &&
      (!channel || channel === "bol" || c.id === channel),
  );
  const collected = stores.length > 0 && stores.every((c) => invoiceSourceTime(c) != null);
  const bol = (retail.data ?? [])
    .filter(
      (d) =>
        visible(d.organization_id, d.external_id) &&
        (!channel || channel === "bol" || d.channel_id === channel),
    )
    .sort((a, b) => (b.occurred_at ?? "").localeCompare(a.occurred_at ?? ""));
  const requests = (requested.data ?? []).filter(
    (r) =>
      visible(r.organization_id, r.order_reference + " " + r.shipment_id) &&
      (!channel || channel === "bol" || channel === r.channel_id),
  );
  const reqPages = usePages(requests, f.key, 6);
  const confirmed =
    stores.length > 0 &&
    stores.every((c) => !!(c.sync_sources as Record<string, unknown> | null)?.["invoice_requests"]);
  const conflict = stores.filter((c) => c.sync_status === "error" || c.sync_status === "partial");
  const bPages = usePages(bol, f.key, 6),
    oPages = usePages(old, f.key, 6),
    pages = usePages(docs, f.key, 6);
  const kind = (k: string) => f.update({ kind: k });
  async function pdf(id: string) {
    set(true);
    try {
      const { data, error } = await supabase
        .from("seller_documents")
        .select("*")
        .eq("id", id)
        .single();
      if (!data || error) throw new Error("تعذّرت قراءة النسخة المحفوظة");
      const { makeInvoiceFile } = await import("@/lib/invoice-file");
      const blob = await makeInvoiceFile(
        data,
        issued.data?.find((x) => x.id === data.original_id)?.document_no,
      );
      download(data.document_no + ".pdf", blob, blob.type);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر إصدار الملف");
    } finally {
      set(false);
    }
  }
  return (
    <div className="stack" id="invoices">
      <SourceHealth sources={[issued, retail, archived, requested]} />
      {pending.length > 0 && (
        <Notice color="amber">
          <b>{pending.length} من طلبات bol بانتظار فاتورة داخلية</b>
          <p>
            راجع تفاصيل البنود ومطابقة أسعارها مع إجمالي الطلب. يعاد الفحص تلقائيًا عند وصول
            التفاصيل.
          </p>
          <div className="controls">
            {pending.slice(0, 5).map((o) => (
              <Jump
                key={o.id}
                href={"/orders?item=" + encodeURIComponent(o.id)}
                className="text-btn"
              >
                <bdi>{o.ref}</bdi>
              </Jump>
            ))}
          </div>
        </Notice>
      )}
      <Panel
        title="الفواتير الصادرة"
        icon={ReceiptText}
        hint="جميع الفترات ضمن الشركة والقناة · لا رفع أو إرسال خارجي"
        tools={
          <SearchBox
            label="بحث برقم الفاتورة أو الشركة…"
            value={f.get("invoice")}
            change={(invoice) => f.update({ invoice })}
          />
        }
      >
        <div className="toolbar pad">
          <div className="chips">
            <button aria-pressed={scope === "issued"} onClick={() => kind("issued")}>
              نسخ الطلبات {issued.data ? docs.length : "—"}
            </button>
            <button aria-pressed={scope === "legacy"} onClick={() => kind("legacy")}>
              الأرشيف {archived.data ? old.length : "—"}
            </button>
          </div>
          {scope === "issued" ? (
            <FileExport
              name="seller-documents"
              headers={["الرقم", "المرجع", "النوع", "التاريخ", "الشركة", "المبلغ EUR", "الحالة"]}
              rows={docs.map((d) => [
                d.document_no,
                d.order_reference,
                d.kind,
                d.created_at,
                company(d.organization_id),
                amountCell(d.amount_cents),
                d.draft ? "مسودة" : "صادرة",
              ])}
            />
          ) : (
            <FileExport
              name="archived-invoices"
              headers={["الرقم", "الشركة", "المتجر", "المبلغ EUR", "التاريخ"]}
              rows={old.map((d) => [
                d.number,
                company(d.organization_id),
                d.seller_account,
                amountCell(d.gross_cents),
                d.created_at,
              ])}
            />
          )}
        </div>
        {scope === "issued" ? (
          docs.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {[
                        "رقم الفاتورة",
                        "الشركة",
                        "تاريخ الإصدار",
                        "الطلب",
                        "النوع",
                        "الإجمالي",
                        "الحالة",
                        "إجراءات",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pages.visible.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <bdi>{d.document_no}</bdi>
                        </td>
                        <td>{company(d.organization_id)}</td>
                        <td>{localDate(d.created_at)}</td>
                        <td>
                          <Jump
                            className="text-btn"
                            href={`/orders?source=${d.channel_id ? "bol" : "manual"}&search=${encodeURIComponent(d.order_reference)}&org=${d.organization_id}`}
                          >
                            {d.order_reference}
                          </Jump>
                        </td>
                        <td>{d.kind === "credit" ? "إشعار دائن" : "فاتورة"}</td>
                        <td>{euro(d.amount_cents)}</td>
                        <td>
                          <Pill color={d.draft ? "amber" : "green"}>
                            {d.draft ? "مسودة" : "صادرة"}
                          </Pill>
                        </td>
                        <td>
                          <Btn disabled={busy} onClick={() => void pdf(d.id)}>
                            <Download size={15} />
                            PDF
                          </Btn>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pages {...pages.controls} />
            </>
          ) : (
            issued.data && <EmptyState>لا توجد مستندات مطابقة.</EmptyState>
          )
        ) : old.length ? (
          <>
            <div className="scroller">
              <table className="data">
                <thead>
                  <tr>
                    <th>رقم الفاتورة</th>
                    <th>الشركة</th>
                    <th>حساب البائع</th>
                    <th>المبلغ</th>
                    <th>التاريخ</th>
                  </tr>
                </thead>
                <tbody>
                  {oPages.visible.map((d) => (
                    <tr key={d.id}>
                      <td>{d.number}</td>
                      <td>{company(d.organization_id)}</td>
                      <td>{d.seller_account}</td>
                      <td>{euro(d.gross_cents)}</td>
                      <td>{localDate(d.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pages {...oPages.controls} />
          </>
        ) : (
          archived.data && <EmptyState>لا فواتير مؤرشفة مطابقة.</EmptyState>
        )}
      </Panel>
      {channel !== "manual" && (
        <Panel
          title="فواتير bol (قراءة فقط)"
          icon={FileText}
          hint="سجلات القناة المتاحة · حتى ست فترات من 31 يومًا في السحب الكامل"
          tools={
            <>
              <Pill color="blue">
                {retail.data && (bol.length || collected || q) ? bol.length : "غير مثبت"} فاتورة
              </Pill>
              <FileExport
                name="bol-invoices"
                headers={[
                  "رقم الفاتورة",
                  "النوع",
                  "الشركة",
                  "المبلغ EUR",
                  "تاريخ الإصدار",
                  "آخر مزامنة",
                ]}
                rows={bol.map((d) => [
                  d.external_id,
                  d.status,
                  company(d.organization_id),
                  amountCell(d.amount_cents),
                  d.occurred_at,
                  d.synced_at,
                ])}
              />
            </>
          }
        >
          {(!collected || conflict.length > 0) && (
            <div className="pad">
              <Notice color="amber">
                {!collected
                  ? "لم تتأكد قراءة الفواتير لكل الحسابات المحددة."
                  : "تعذّرت بعض القراءات."}{" "}
                تعرض القائمة آخر سجلات محفوظة فقط.
                {conflict.map((c) => (
                  <p key={c.id}>
                    {c.store_name} · {c.sync_error ?? "راجع حالة المزامنة"}
                  </p>
                ))}
              </Notice>
            </div>
          )}
          {bol.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {[
                        "رقم الفاتورة",
                        "النوع",
                        "الشركة",
                        "المبلغ",
                        "تاريخ الإصدار",
                        "آخر مزامنة",
                      ].map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bPages.visible.map((d) => (
                      <tr key={d.id}>
                        <td>{d.external_id}</td>
                        <td>{d.status ?? "—"}</td>
                        <td>{company(d.organization_id)}</td>
                        <td>{euro(d.amount_cents)}</td>
                        <td>{localDate(d.occurred_at)}</td>
                        <td>{localDate(d.synced_at, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pages {...bPages.controls} />
            </>
          ) : (
            !!retail.data &&
            collected && <EmptyState>لا توجد فواتير مطابقة في السجلات المقروءة.</EmptyState>
          )}
          <div className="pad muted">
            {stores.map((c) => (
              <div key={c.id}>
                {c.store_name ?? c.name} · آخر قراءة ناجحة للفواتير ·{" "}
                {localDate(invoiceSourceTime(c), true)}
              </div>
            ))}
          </div>
        </Panel>
      )}
      {channel !== "manual" && (
        <Panel
          title="طلبات فواتير العملاء"
          icon={ReceiptText}
          hint="الطلبات الواردة من bol · تنزيل النسخة محفوظ محليًا، الرفع للقناة غير مفعّل"
        >
          {requests.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {[
                        "رقم الطلب",
                        "الشركة",
                        "رقم الشحنة",
                        "حالة الطلب",
                        "آخر قراءة",
                        "الفاتورة",
                      ].map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {reqPages.visible.map((r) => {
                      const invoice = issued.data?.find(
                        (s) =>
                          s.channel_id === r.channel_id &&
                          s.organization_id === r.organization_id &&
                          s.order_reference === r.order_reference &&
                          s.kind === "invoice",
                      );
                      return (
                        <tr key={r.channel_id + r.shipment_id}>
                          <td>
                            {me?.companies.some(
                              (c) => c.id === r.organization_id && c.sections?.includes("الطلبات"),
                            ) ? (
                              <Jump
                                href={
                                  "/orders?item=" +
                                  encodeURIComponent(r.channel_id + ":" + r.order_reference)
                                }
                                className="text-btn"
                              >
                                {r.order_reference}
                              </Jump>
                            ) : (
                              r.order_reference
                            )}
                          </td>
                          <td>{company(r.organization_id)}</td>
                          <td>{r.shipment_id}</td>
                          <td>
                            <Pill color={r.status === "INVOICE_REQUESTED" ? "amber" : "blue"}>
                              {r.status === "INVOICE_REQUESTED" ? "بانتظار الرفع" : r.status}
                            </Pill>
                          </td>
                          <td>{localDate(r.observed_at, true)}</td>
                          <td>
                            {invoice ? (
                              <Btn disabled={busy} onClick={() => void pdf(invoice.id)}>
                                <Download size={15} />
                                {invoice.document_no}
                              </Btn>
                            ) : (
                              "غير متاحة"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pages {...reqPages.controls} />
            </>
          ) : (
            <EmptyState>
              {confirmed && requested.data
                ? "لا طلبات فواتير مطابقة"
                : "قراءة طلبات الفواتير غير مثبتة لهذه القنوات"}
            </EmptyState>
          )}
        </Panel>
      )}
    </div>
  );
}
