import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Page, Card, Table, Empty, Tag } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ORDER_STAGES,
  aggregateByMother,
  isLate,
  packbonFinalPieces,
  periodStart,
  type OrderStage,
  type SalesPeriod,
} from "@/lib/warehouse-study";
import { bolBestSince, type BolOrderRecord } from "@/lib/home-bol-orders";

const db = supabase as unknown as {
  rpc: (n: string) => Promise<{ data: string | null; error: { message: string } | null }>;
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};
type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export const Route = createFileRoute("/_authenticated/order-flow")({
  head: () => ({ meta: [{ title: "سير الطلبات والباكبون · QNAN" }] }),
  component: OrderFlowPage,
});

async function loadAll() {
  const { data: orgId, error } = await db.rpc("current_org_id");
  if (error) throw new Error(error.message);
  const [o, l, m, b] = await Promise.all([
    db
      .from("order_workflow")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(1000),
    db.from("order_workflow_lines").select("*").eq("organization_id", orgId).limit(5000),
    db
      .from("mother_products")
      .select("id,name,sku,platform_code,color,size_label,image_url,warehouse_location")
      .eq("organization_id", orgId)
      .limit(1000),
    db
      .from("bol_readonly_records")
      .select("status,amount_cents,occurred_at,raw")
      .eq("kind", "order")
      .limit(5000),
  ]);
  for (const r of [o, l, m]) if (r.error) throw new Error(r.error.message);
  return {
    orgId: orgId as string,
    orders: (o.data ?? []) as Row[],
    lines: (l.data ?? []) as Row[],
    mothers: (m.data ?? []) as Row[],
    bolOrders: (b.error ? [] : (b.data ?? [])) as BolOrderRecord[],
  };
}

function printPackbons(orders: Row[], lines: Row[]) {
  const html = orders
    .map(
      (o) => `
    <section style="page-break-after:always;font-family:Arial;padding:24px">
      <div style="border:2px solid #111;padding:16px;margin-bottom:16px">
        <b>ملصق شحن</b> ${o.label_source === "own" ? "(ملصق من عندنا — لم يأتِ من bol/Sendcloud)" : `(${o.label_source ?? "bol"})`}
        <div>طلب ${o.order_ref} · ${o.customer_name ?? ""} · تتبع ${o.tracking_code ?? "—"}</div>
      </div>
      <h2>باكبون — طلب ${o.order_ref}</h2>
      <p>التغليف: ${o.package_type === "brievenbus" ? "صندوق بريد" : "باكيت"}</p>
      ${lines
        .filter((l) => l.workflow_id === o.id)
        .map(
          (l) => `
        <div style="display:flex;gap:16px;border-bottom:1px solid #ddd;padding:12px 0">
          ${l.image_url ? `<img src="${l.image_url}" style="width:80px;height:80px;object-fit:cover"/>` : ""}
          <div><b>${l.final_pieces ?? packbonFinalPieces(l.order_qty, l.pieces_per_offer)} × ${l.product_name}</b>
          <div>SKU ${l.sku ?? "—"} · ${l.platform_code ?? ""} · لون ${l.color ?? "—"} · مقاس ${l.size_label ?? "—"}</div>
          <div>موقع المنتج: ${l.warehouse_location ?? "—"}</div></div>
        </div>`,
        )
        .join("")}
    </section>`,
    )
    .join("");
  const w = window.open("", "_blank");
  if (!w) throw new Error("المتصفح منع نافذة الطباعة");
  w.document.write(`<html dir="rtl"><body>${html}<script>window.print()</script></body></html>`);
  w.document.close();
}

function OrderFlowPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["order-flow"], queryFn: loadAll });
  const [stage, setStage] = useState<OrderStage>(
    () => (new URLSearchParams(window.location.search).get("stage") as OrderStage) || "new",
  );
  const [search, setSearch] = useState(
    () => new URLSearchParams(window.location.search).get("search") ?? "",
  );
  const [picked, setPicked] = useState<string[]>([]);
  const [pkg, setPkg] = useState("pakket");
  const [period, setPeriod] = useState<SalesPeriod>("today");
  const [form, setForm] = useState({
    ref: "",
    customer: "",
    store: "IBBO",
    mother: "",
    qty: "1",
    pieces: "1",
    amount: "",
  });
  useEffect(() => {
    const section = new URLSearchParams(window.location.search).get("section");
    if (section)
      document.getElementById(`order-${section}`)?.scrollIntoView({ behavior: "smooth" });
  }, [q.data]);
  const data = q.data;
  const orders = useMemo(() => data?.orders ?? [], [data]);
  const lines = useMemo(() => data?.lines ?? [], [data]);
  const rows = orders.filter(
    (o) =>
      o.stage === stage &&
      (!search ||
        `${o.order_ref} ${o.customer_name ?? ""} ${o.tracking_code ?? ""} ${lines
          .filter((l) => l.workflow_id === o.id)
          .map((l) => l.product_name)
          .join(" ")}`
          .toLowerCase()
          .includes(search.toLowerCase())),
  );
  const bolBest = bolBestSince(data?.bolOrders ?? [], periodStart(period));
  const best = aggregateByMother(
    lines
      .filter((l) => new Date(l.created_at) >= periodStart(period))
      .map((l) => ({
        motherId: l.mother_id ?? l.product_name,
        quantity: l.final_pieces ?? l.order_qty * l.pieces_per_offer,
        amountCents: l.amount_cents,
      })),
  );

  const run = useMutation({
    mutationFn: async (fn: () => Promise<void>) => fn(),
    onSuccess: () => {
      toast.success("تم");
      setPicked([]);
      qc.invalidateQueries({ queryKey: ["order-flow"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const act = (fn: () => Promise<void>) => run.mutate(fn);
  async function updatePicked(patch: Row) {
    if (!picked.length) throw new Error("اختر طلبات أولاً");
    const { error } = await db
      .from("order_workflow")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .in("id", picked);
    if (error) throw new Error(error.message);
  }
  async function createOrder() {
    const mother = (data?.mothers ?? []).find((m) => m.id === form.mother);
    const { data: o, error } = await db
      .from("order_workflow")
      .insert({
        organization_id: data!.orgId,
        order_ref: form.ref,
        customer_name: form.customer,
        store_name: form.store,
        amount_cents: Math.round(Number(form.amount || 0) * 100),
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    if (mother) {
      const { error: le } = await db.from("order_workflow_lines").insert({
        organization_id: data!.orgId,
        workflow_id: o.id,
        mother_id: mother.id,
        product_name: mother.name,
        sku: mother.sku,
        platform_code: mother.platform_code,
        color: mother.color,
        size_label: mother.size_label,
        image_url: mother.image_url,
        warehouse_location: mother.warehouse_location,
        order_qty: Number(form.qty || 1),
        pieces_per_offer: Number(form.pieces || 1),
        amount_cents: Math.round(Number(form.amount || 0) * 100),
      });
      if (le) throw new Error(le.message);
    }
  }

  if (q.isLoading) return <Page title="سير الطلبات">جارٍ التحميل…</Page>;
  if (q.error)
    return (
      <Page title="سير الطلبات">
        <Card>خطأ: {(q.error as Error).message}</Card>
      </Page>
    );
  return (
    <Page
      title="سير الطلبات والباكبون"
      intro="تأكيد جماعي، ملصقات وباكبون بالنتيجة النهائية، ثم انتظار الشحن وتم الشحن. كتابة bol تبقى مخزوناً فقط على IBBO."
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {ORDER_STAGES.map((s) => (
          <Button
            key={s.key}
            variant={stage === s.key ? "default" : "outline"}
            onClick={() => {
              setStage(s.key);
              setPicked([]);
            }}
          >
            {s.label} ({orders.filter((o) => o.stage === s.key).length})
          </Button>
        ))}
      </div>
      <Card className="mb-4">
        <h2 id="order-new" className="mb-3 font-semibold">
          طلب يدوي/اختبار
        </h2>
        <div className="grid gap-2 sm:grid-cols-4">
          <Input
            placeholder="رقم الطلب"
            value={form.ref}
            onChange={(e) => setForm({ ...form, ref: e.target.value })}
          />
          <Input
            placeholder="العميل"
            value={form.customer}
            onChange={(e) => setForm({ ...form, customer: e.target.value })}
          />
          <Input
            placeholder="المتجر/القناة"
            value={form.store}
            onChange={(e) => setForm({ ...form, store: e.target.value })}
          />
          <select
            className="rounded-md border px-2"
            value={form.mother}
            onChange={(e) => setForm({ ...form, mother: e.target.value })}
          >
            <option value="">اختر الأمية</option>
            {(data?.mothers ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.platform_code} {m.name}
              </option>
            ))}
          </select>
          <Input
            type="number"
            placeholder="عدد الطلب"
            value={form.qty}
            onChange={(e) => setForm({ ...form, qty: e.target.value })}
          />
          <Input
            type="number"
            placeholder="قطع العرض وقت البيع"
            value={form.pieces}
            onChange={(e) => setForm({ ...form, pieces: e.target.value })}
          />
          <Input
            type="number"
            step="0.01"
            placeholder="المبلغ €"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
          />
          <Button onClick={() => act(createOrder)}>إنشاء</Button>
        </div>
      </Card>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="بحث برقم/عميل/منتج/كود شحن"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="rounded-md border px-2"
          value={pkg}
          onChange={(e) => setPkg(e.target.value)}
        >
          <option value="pakket">باكيت</option>
          <option value="brievenbus">صندوق بريد هولندا</option>
        </select>
        {stage === "new" && (
          <Button
            onClick={() =>
              act(() =>
                updatePicked({
                  stage: "confirmed",
                  package_type: pkg,
                  label_source: "own",
                  confirmed_at: new Date().toISOString(),
                }),
              )
            }
          >
            تأكيد جماعي + ملصق
          </Button>
        )}
        {stage === "confirmed" && (
          <Button
            onClick={() =>
              act(async () => {
                const sel = orders.filter((o) => picked.includes(o.id));
                printPackbons(sel, lines);
                await updatePicked({ stage: "awaiting_shipment" });
              })
            }
          >
            تجميع ملصق+باكبون PDF وانتظار الشحن
          </Button>
        )}
        {stage === "awaiting_shipment" && (
          <Button
            onClick={() =>
              act(() =>
                updatePicked({
                  stage: "shipped",
                  shipped_at: new Date().toISOString(),
                  tracking_state: "in_transit",
                }),
              )
            }
          >
            تأكيد شحن جماعي
          </Button>
        )}
        <Button
          variant="outline"
          disabled={!picked.length}
          onClick={() => {
            try {
              printPackbons(
                orders.filter((o) => picked.includes(o.id)),
                lines,
              );
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        >
          إعادة طباعة
        </Button>
      </div>
      <Table
        head={[
          "",
          "الطلب",
          "المتجر/العميل",
          "المنتجات (النتيجة النهائية)",
          "التغليف/الملصق",
          "الحالة",
          "",
        ]}
      >
        {rows.length === 0 && <Empty cols={7} text="لا طلبات بهذا القسم" />}
        {rows.map((o) => (
          <tr key={o.id} className={isLate(o.ship_by, o.stage) ? "bg-destructive/5" : ""}>
            <td className="px-3 py-3">
              <input
                type="checkbox"
                checked={picked.includes(o.id)}
                onChange={(e) =>
                  setPicked(e.target.checked ? [...picked, o.id] : picked.filter((x) => x !== o.id))
                }
              />
            </td>
            <td className="px-4 py-3 font-medium">
              {o.order_ref}
              {isLate(o.ship_by, o.stage) && <Tag tone="danger">متأخر شحن</Tag>}
            </td>
            <td className="px-4 py-3">
              {o.store_name ?? o.channel}
              <div className="text-xs">{o.customer_name ?? ""}</div>
            </td>
            <td className="px-4 py-3">
              {lines
                .filter((l) => l.workflow_id === o.id)
                .map((l) => (
                  <div key={l.id}>
                    {l.final_pieces ?? packbonFinalPieces(l.order_qty, l.pieces_per_offer)} ×{" "}
                    {l.product_name} {l.color ?? ""} {l.size_label ?? ""} ·{" "}
                    {l.warehouse_location ?? ""}
                  </div>
                ))}
            </td>
            <td className="px-4 py-3">
              {o.package_type === "brievenbus"
                ? "صندوق بريد"
                : o.package_type === "pakket"
                  ? "باكيت"
                  : "—"}
              <div className="text-xs">
                {o.label_source === "own" ? "ملصق من عندنا" : (o.label_source ?? "بلا ملصق")}
              </div>
            </td>
            <td className="px-4 py-3">
              {o.stage === "delivered" || o.tracking_state === "delivered" ? (
                <Tag tone="success">تم التسليم</Tag>
              ) : o.stage === "shipped" ? (
                <span>🚚 بالطريق {o.tracking_code ?? "بلا كود — راجع وعدّل"}</span>
              ) : (
                ORDER_STAGES.find((s) => s.key === o.stage)?.label
              )}
            </td>
            <td className="px-4 py-3">
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    act(async () => {
                      await db.from("order_workflow").update({ stage: "cancelled" }).eq("id", o.id);
                    })
                  }
                >
                  إلغاء
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    act(async () => {
                      await db.from("order_workflow").update({ stage: "returned" }).eq("id", o.id);
                    })
                  }
                >
                  مرتجع
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </Table>
      <Card className="mt-6">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 id="order-best" className="font-semibold">
            الأكثر مبيعاً
          </h2>
          {(
            [
              ["today", "اليوم"],
              ["week", "أسبوع"],
              ["month30", "30 يوم"],
              ["year", "هذا العام"],
              ["days360", "آخر 360 يوم"],
            ] as [SalesPeriod, string][]
          ).map(([k, l]) => (
            <Button
              key={k}
              size="sm"
              variant={period === k ? "default" : "outline"}
              onClick={() => setPeriod(k)}
            >
              {l}
            </Button>
          ))}
        </div>
        {bolBest.length > 0 ? (
          bolBest.slice(0, 20).map((b) => (
            <div key={b.ean} className="flex justify-between border-b py-2 text-sm">
              <span>
                {b.title ?? b.ean}{" "}
                <span className="text-muted-foreground" dir="ltr">
                  {b.ean}
                </span>
              </span>
              <b>
                {b.quantity} قطعة · {(b.amountCents / 100).toFixed(2)} €
              </b>
            </div>
          ))
        ) : best.length === 0 ? (
          <p className="text-sm text-muted-foreground">لا مبيعات بهذه المدة</p>
        ) : (
          best.slice(0, 20).map((b) => {
            const m = (data?.mothers ?? []).find((x) => x.id === b.motherId);
            return (
              <div key={b.motherId} className="flex justify-between border-b py-2 text-sm">
                <span>
                  {m?.platform_code ?? ""} {m?.name ?? b.motherId}
                </span>
                <b>{b.quantity} قطعة</b>
              </div>
            );
          })
        )}
      </Card>
    </Page>
  );
}
