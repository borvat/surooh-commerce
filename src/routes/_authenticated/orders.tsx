import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelOrder, errMsg, fulfillOrder, listOrders, PAGE_SIZE } from "@/lib/inventory";
import { usePermissions } from "@/lib/auth";
import { fmtDate } from "@/components/app/ui-bits";
import { Page, Table, Empty, Tag } from "@/components/app/page";
import { supabase } from "@/integrations/supabase/client";
import { NewOrderDialog } from "@/components/app/merchant";

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({
    meta: [
      { title: "الطلبات · QNAN" },
      { name: "description", content: "طلبات البيع والشحن من المستودع أو bol في QNAN." },
      { property: "og:title", content: "الطلبات · QNAN" },
      { property: "og:description", content: "طلبات البيع والشحن من المستودع أو bol في QNAN." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrdersPage,
});

const statusAr = {
  placed: ["بانتظار الشحن", "warning"],
  fulfilled: ["تم الشحن", "success"],
  cancelled: ["ملغى", "neutral"],
} as const;

function OrdersPage() {
  const perm = usePermissions();
  const qc = useQueryClient();
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState("all");
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["orders", page, status],
    queryFn: () => listOrders({ page, status }),
  });
  const act = useMutation({
    mutationFn: (v: { id: string; kind: "ship" | "cancel" }) =>
      v.kind === "ship" ? fulfillOrder(v.id) : cancelOrder(v.id),
    onSuccess: (_d, v) => {
      toast.success(
        v.kind === "ship"
          ? "تم الشحن — خُصمت القطع من المستودع"
          : "تم الإلغاء — عادت القطع إلى المتاح",
      );
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const pages = Math.max(1, Math.ceil((q.data?.count ?? 0) / PAGE_SIZE));
  return (
    <Page
      title="الطلبات"
      intro="طلبات البيع من حساباتك. المخزون الداخلي يتغيّر فقط للطلبات التي «تُشحن من مستودعنا»؛ طلبات «تشحنها bol.com» تُسجَّل فقط."
    >
      <div className="mb-4 flex gap-1">
        {[
          ["all", "الكل"],
          ["placed", "بانتظار الشحن"],
          ["fulfilled", "تم الشحن"],
          ["cancelled", "ملغى"],
        ].map(([k, l]) => (
          <Button
            key={k}
            size="sm"
            variant={status === k ? "default" : "outline"}
            onClick={() => {
              setStatus(k!);
              setPage(0);
            }}
          >
            {l}
          </Button>
        ))}
      </div>
      <Table head={["الطلب", "الحساب", "التاريخ", "المنتجات", "طريقة الشحن", "الحالة", ""]}>
        {(q.data?.rows ?? []).length === 0 && (
          <Empty cols={7} text={q.isLoading ? "جارٍ التحميل…" : "لا توجد طلبات."} />
        )}
        {(q.data?.rows ?? []).map((o) => {
          const lines = o.order_lines ?? [];
          const fms = new Set(lines.map((l) => l.fulfillment_method));
          const [label, tone] = statusAr[o.status as keyof typeof statusAr] ?? [
            o.status,
            "neutral",
          ];
          return (
            <tr key={o.id}>
              <td className="px-4 py-2 num font-medium">
                #{o.order_number}
                {o.external_ref && (
                  <div className="text-[11px] text-muted-foreground" dir="ltr">
                    {o.external_ref}
                  </div>
                )}
              </td>
              <td className="px-4 py-2 text-sm">{o.sales_channels?.name ?? "يدوي"}</td>
              <td className="px-4 py-2 text-xs text-muted-foreground">{fmtDate(o.created_at)}</td>
              <td className="px-4 py-2 text-sm">
                {lines.map((l, i) => (
                  <div key={i}>
                    {l.quantity} × {l.products?.name}
                  </div>
                ))}
              </td>
              <td className="px-4 py-2 text-sm">
                {[...fms].map((f) => (
                  <div key={f}>
                    {f === "FBB" ? "تشحنه bol.com" : "يُشحن من مستودعنا"}{" "}
                    <span className="text-[10px] text-muted-foreground">{f}</span>
                  </div>
                ))}
              </td>
              <td className="px-4 py-2">
                <Tag tone={tone}>{label}</Tag>
              </td>
              <td className="px-4 py-2">
                {perm.canOperate && o.status === "placed" && (
                  <div className="flex justify-end gap-1">
                    <Button
                      size="sm"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ id: o.id, kind: "ship" })}
                    >
                      تم الشحن
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={act.isPending}
                      onClick={() =>
                        confirm("إلغاء هذا الطلب؟") && act.mutate({ id: o.id, kind: "cancel" })
                      }
                    >
                      إلغاء
                    </Button>
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
      {pages > 1 && (
        <div className="mt-3 flex items-center gap-2 text-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            السابق
          </Button>
          <span>
            {page + 1} / {pages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            التالي
          </Button>
        </div>
      )}
      <BolReadonlyPanel />
      {perm.isAdmin && (
        <details className="mt-4 rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            بيئة الاختبار (للمطوّرين)
          </summary>
          <div className="mt-3">
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              إنشاء طلب اختبار
            </Button>{" "}
            <span className="text-xs text-muted-foreground">
              يحجز مخزوناً حقيقياً — للاختبار فقط.
            </span>
          </div>
        </details>
      )}
      <NewOrderDialog open={open} onOpenChange={setOpen} />
    </Page>
  );
}

const BOL_KINDS = [
  ["order", "طلبات bol"],
  ["shipment", "شحنات وملصقات VVB"],
  ["return", "مرتجعات bol"],
  ["invoice", "فواتير bol"],
] as const;

type BolRow = {
  id: string;
  kind: string;
  external_id: string;
  status: string | null;
  amount_cents: number | null;
  occurred_at: string | null;
  synced_at: string;
};

/** bol read-only pull view: orders, shipments/labels, returns, invoices. */
function BolReadonlyPanel() {
  const q = useQuery({
    queryKey: ["bol-readonly-records"],
    queryFn: async () => {
      const { data, error } = await (
        supabase as never as {
          from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
        }
      )
        .from("bol_readonly_records")
        .select("id,kind,external_id,status,amount_cents,occurred_at,synced_at")
        .order("occurred_at", { ascending: false, nullsFirst: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as BolRow[];
    },
  });
  const rows = q.data ?? [];
  return (
    <section className="mt-6">
      <h2 className="mb-1 text-lg font-bold">bol — قراءة فقط</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        طلبات وشحنات/ملصقات ومرتجعات وفواتير الحساب المربوط (IBBO)، تُسحب مع المزامنة. لا تأكيد طلب
        ولا أي كتابة إلى bol.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {BOL_KINDS.map(([kind, label]) => {
          const list = rows.filter((r) => r.kind === kind).slice(0, 10);
          const count = rows.filter((r) => r.kind === kind).length;
          return (
            <div key={kind} className="rounded-lg border p-3">
              <div className="mb-2 flex items-center justify-between font-bold">
                <span>{label}</span>
                <Tag tone="neutral">{count}</Tag>
              </div>
              {list.length === 0 && (
                <div className="text-sm text-muted-foreground">
                  {q.isLoading ? "جارٍ التحميل…" : "لا سجلات بعد — شغّل المزامنة من القنوات."}
                </div>
              )}
              {list.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between border-t py-1.5 text-sm"
                >
                  <span dir="ltr" className="font-medium">
                    {r.external_id}
                  </span>
                  <span className="text-muted-foreground">{r.status ?? "—"}</span>
                  <span>
                    {r.amount_cents != null ? `${(r.amount_cents / 100).toFixed(2)} €` : "—"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {r.occurred_at ? fmtDate(r.occurred_at) : ""}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
