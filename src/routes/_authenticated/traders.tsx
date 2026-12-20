import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Page, Card, Table, Empty, Tag } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const db = supabase as unknown as {
  rpc: (n: string) => Promise<{ data: string | null; error: { message: string } | null }>;
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};
type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const eur = (v?: number | null) => (v == null ? "—" : `€${(v / 100).toFixed(2)}`);
const cents = (v: string) => Math.round(Number(v || 0) * 100);

export const Route = createFileRoute("/_authenticated/traders")({
  head: () => ({ meta: [{ title: "التجار والمشتريات · QNAN" }] }),
  component: TradersPage,
});

async function loadAll() {
  const { data: orgId, error } = await db.rpc("current_org_id");
  if (error) throw new Error(error.message);
  const tables = [
    "suppliers",
    "supplier_product_prices",
    "supplier_invoices",
    "supplier_payments",
    "purchase_orders",
    "mother_products",
    "warehouses",
  ] as const;
  const res = await Promise.all(
    tables.map((t) => db.from(t).select("*").eq("organization_id", orgId).limit(2000)),
  );
  // warehouses may not carry organization_id in older schema
  const out: Record<string, Row[]> = {};
  tables.forEach((t, i) => {
    out[t] = res[i]?.error ? [] : (res[i]?.data ?? []);
  });
  if (res[0]?.error) throw new Error(res[0].error.message);
  return { orgId: orgId as string, ...out } as Row;
}

function TradersPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["traders"], queryFn: loadAll });
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState(
    () => new URLSearchParams(window.location.search).get("search") ?? "",
  );
  const [form, setForm] = useState({ name: "", email: "", country: "", phone: "" });
  const [price, setPrice] = useState({ mother: "", amount: "", qty: "", ship: "pakket" });
  const [invoice, setInvoice] = useState({
    number: "",
    total: "",
    due: "",
    file: "",
    source: "upload",
  });
  const [po, setPo] = useState({ mother: "", qty: "", amount: "" });
  const d = q.data;
  const visibleSuppliers = (d?.suppliers ?? []).filter((sup: Row) => {
    const t = search.trim().toLowerCase();
    if (!t) return true;
    if (
      String(sup.name ?? "")
        .toLowerCase()
        .includes(t)
    )
      return true;
    const linked = (d?.supplier_product_prices ?? []).filter(
      (pr: Row) => pr.supplier_id === sup.id,
    );
    return linked.some((pr: Row) =>
      String((d?.mother_products ?? []).find((m: Row) => m.id === pr.mother_id)?.name ?? "")
        .toLowerCase()
        .includes(t),
    );
  });
  const suppliers: Row[] = useMemo(() => d?.suppliers ?? [], [d]);
  const prices: Row[] = useMemo(() => d?.supplier_product_prices ?? [], [d]);
  const invoices: Row[] = useMemo(() => d?.supplier_invoices ?? [], [d]);
  const payments: Row[] = useMemo(() => d?.supplier_payments ?? [], [d]);
  const mothers: Row[] = useMemo(() => d?.mother_products ?? [], [d]);
  const run = useMutation({
    mutationFn: async (fn: () => Promise<void>) => fn(),
    onSuccess: () => {
      toast.success("تم");
      qc.invalidateQueries({ queryKey: ["traders"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const act = (fn: () => Promise<void>) => run.mutate(fn);
  const volume = (sid: string) =>
    invoices.filter((i) => i.supplier_id === sid).reduce((s, i) => s + (i.total_cents ?? 0), 0);
  const paid = (sid: string) =>
    payments.filter((p: Row) => p.supplier_id === sid).reduce((s, p) => s + p.amount_cents, 0);

  if (q.isLoading) return <Page title="التجار">جارٍ التحميل…</Page>;
  if (q.error)
    return (
      <Page title="التجار">
        <Card>خطأ: {(q.error as Error).message}</Card>
      </Page>
    );
  return (
    <Page
      title="التجار والمشتريات"
      intro="ادخل على التاجر لبياناته وحجم الشغل ثم منتجاته. منتج قد يكون له أكثر من تاجر، والأرخص يظهر أولاً."
    >
      <Card className="mb-4">
        <h2 className="mb-3 font-semibold">إضافة تاجر</h2>
        <div className="grid gap-2 sm:grid-cols-5">
          <Input
            placeholder="الاسم"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            placeholder="الإيميل"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            placeholder="البلد"
            value={form.country}
            onChange={(e) => setForm({ ...form, country: e.target.value })}
          />
          <Input
            placeholder="الهاتف"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <Button
            onClick={() =>
              act(async () => {
                const { error } = await db
                  .from("suppliers")
                  .insert({ organization_id: d!.orgId, ...form });
                if (error) throw new Error(error.message);
                setForm({ name: "", email: "", country: "", phone: "" });
              })
            }
          >
            إضافة
          </Button>
        </div>
      </Card>
      <div className="mb-3 flex gap-2">
        <Input
          placeholder="بحث بتاجر أو منتج لإعادة طلبه"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <Button variant="outline" onClick={() => setSearch("")}>
            عرض الكل
          </Button>
        )}
      </div>
      <Table head={["التاجر", "البيانات", "حجم الشغل", "مدفوع / متبقٍ", "منتجات", ""]}>
        {visibleSuppliers.length === 0 && (
          <Empty
            cols={6}
            text={
              search ? "لا تاجر مرتبط بهذا المنتج بعد — أضف تاجراً واربطه بسعر شراء" : "لا تجار بعد"
            }
          />
        )}
        {visibleSuppliers.map((s: Row) => [
          <tr key={s.id}>
            <td className="px-4 py-3 font-medium">
              <button
                className="underline"
                onClick={() => setOpenId(openId === s.id ? null : s.id)}
              >
                {s.name}
              </button>
            </td>
            <td className="px-4 py-3 text-sm">
              {s.email ?? "—"} · {s.country ?? ""} · {s.phone ?? ""}
            </td>
            <td className="px-4 py-3">{eur(volume(s.id))}</td>
            <td className="px-4 py-3">
              {eur(paid(s.id))} / {eur(volume(s.id) - paid(s.id))}
            </td>
            <td className="px-4 py-3">
              {
                new Set(prices.filter((p: Row) => p.supplier_id === s.id).map((p) => p.mother_id))
                  .size
              }
            </td>
            <td className="px-4 py-3">
              <Button size="sm" variant="outline" onClick={() => setOpenId(s.id)}>
                فتح
              </Button>
            </td>
          </tr>,
          openId === s.id && (
            <tr key={`${s.id}-open`}>
              <td colSpan={6} className="bg-muted/30 px-4 py-4">
                <div className="grid gap-5 lg:grid-cols-3">
                  <div>
                    <h3 className="mb-2 font-semibold">منتجاته وأسعار الشراء</h3>
                    {prices
                      .filter((p: Row) => p.supplier_id === s.id)
                      .sort((a, b) => a.unit_price_cents - b.unit_price_cents)
                      .map((p) => {
                        const m = mothers.find((x) => x.id === p.mother_id);
                        const cheapest = Math.min(
                          ...prices
                            .filter((x) => x.mother_id === p.mother_id)
                            .map((x) => x.unit_price_cents),
                        );
                        return (
                          <div key={p.id} className="flex justify-between border-b py-2 text-sm">
                            <span>
                              {m?.platform_code} {m?.name} ×{p.quantity} {p.shipping_type ?? ""}
                            </span>
                            <span>
                              {eur(p.unit_price_cents)}{" "}
                              {p.unit_price_cents === cheapest && <Tag tone="success">الأرخص</Tag>}
                            </span>
                          </div>
                        );
                      })}
                    <div className="mt-3 grid gap-2">
                      <select
                        className="rounded-md border px-2 py-2"
                        value={price.mother}
                        onChange={(e) => setPrice({ ...price, mother: e.target.value })}
                      >
                        <option value="">اختر أمية</option>
                        {mothers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.platform_code} {m.name}
                          </option>
                        ))}
                      </select>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="سعر الشراء €"
                        value={price.amount}
                        onChange={(e) => setPrice({ ...price, amount: e.target.value })}
                      />
                      <Input
                        type="number"
                        placeholder="الكمية المشتراة"
                        value={price.qty}
                        onChange={(e) => setPrice({ ...price, qty: e.target.value })}
                      />
                      <select
                        className="rounded-md border px-2 py-2"
                        value={price.ship}
                        onChange={(e) => setPrice({ ...price, ship: e.target.value })}
                      >
                        <option value="pakket">باكيت</option>
                        <option value="brievenbus">صندوق بريد</option>
                      </select>
                      <Button
                        size="sm"
                        onClick={() =>
                          act(async () => {
                            const prev = prices
                              .filter(
                                (p: Row) => p.supplier_id === s.id && p.mother_id === price.mother,
                              )
                              .at(-1);
                            const { error } = await db.from("supplier_product_prices").insert({
                              organization_id: d!.orgId,
                              supplier_id: s.id,
                              mother_id: price.mother,
                              unit_price_cents: cents(price.amount),
                              quantity: Number(price.qty || 0),
                              shipping_type: price.ship,
                            });
                            if (error) throw new Error(error.message);
                            await db
                              .from("mother_products")
                              .update({
                                purchase_price_cents: cents(price.amount),
                                supplier_id: s.id,
                              })
                              .eq("id", price.mother);
                            if (prev && prev.unit_price_cents !== cents(price.amount))
                              toast.warning("تنبيه: تغيّر سعر التاجر عن آخر شراء");
                          })
                        }
                      >
                        ربط منتج وتأكيد سعر الشراء
                      </Button>
                    </div>
                  </div>
                  <div>
                    <h3 className="mb-2 font-semibold">طلب شراء وإرساله بالإيميل</h3>
                    <div className="grid gap-2">
                      <select
                        className="rounded-md border px-2 py-2"
                        value={po.mother}
                        onChange={(e) => setPo({ ...po, mother: e.target.value })}
                      >
                        <option value="">اختر أمية</option>
                        {mothers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.platform_code} {m.name}
                          </option>
                        ))}
                      </select>
                      <Input
                        type="number"
                        placeholder="الكمية"
                        value={po.qty}
                        onChange={(e) => setPo({ ...po, qty: e.target.value })}
                      />
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="سعر القطعة €"
                        value={po.amount}
                        onChange={(e) => setPo({ ...po, amount: e.target.value })}
                      />
                      <Button
                        size="sm"
                        onClick={() =>
                          act(async () => {
                            const wh = (d?.warehouses ?? [])[0];
                            if (!wh) throw new Error("لا مستودع معرف بعد");
                            const m = mothers.find((x) => x.id === po.mother);
                            const ref = `PO-${Date.now()}`;
                            const { error } = await db.from("purchase_orders").insert({
                              organization_id: d!.orgId,
                              supplier_id: s.id,
                              warehouse_id: wh.id,
                              reference: ref,
                              mother_id: po.mother,
                              quantity: Number(po.qty || 0),
                              unit_price_cents: cents(po.amount),
                              emailed_at: new Date().toISOString(),
                              status: "sent",
                            });
                            if (error) throw new Error(error.message);
                            const body = encodeURIComponent(
                              `Purchase order ${ref}\n${m?.platform_code ?? ""} ${m?.name ?? ""} (${m?.sku ?? ""})\nQuantity: ${po.qty}\nUnit price: €${po.amount}`,
                            );
                            window.open(
                              `mailto:${s.email ?? ""}?subject=${encodeURIComponent(`Purchase order ${ref}`)}&body=${body}`,
                            );
                          })
                        }
                      >
                        إصدار وإرسال بالإيميل
                      </Button>
                    </div>
                    <h3 className="mb-2 mt-5 font-semibold">طلبات شراء سابقة</h3>
                    {(d?.purchase_orders ?? [])
                      .filter((p: Row) => p.supplier_id === s.id)
                      .map((p: Row) => (
                        <div key={p.id} className="border-b py-2 text-sm">
                          {p.reference} · {p.status} · {p.quantity ?? ""} ×{" "}
                          {eur(p.unit_price_cents)}
                        </div>
                      ))}
                  </div>
                  <div>
                    <h3 className="mb-2 font-semibold">فواتير ودفعات</h3>
                    {invoices
                      .filter((i) => i.supplier_id === s.id)
                      .map((i) => (
                        <div key={i.id} className="border-b py-2 text-sm">
                          {i.invoice_number} · {eur(i.total_cents)} · مصدر {i.source}{" "}
                          {i.file_name ?? ""} · استحقاق {i.due_date ?? "—"}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              act(async () => {
                                const amount = prompt("مبلغ الدفعة €");
                                if (!amount) return;
                                const { error } = await db.from("supplier_payments").insert({
                                  organization_id: d!.orgId,
                                  supplier_id: s.id,
                                  invoice_id: i.id,
                                  amount_cents: cents(amount),
                                });
                                if (error) throw new Error(error.message);
                              })
                            }
                          >
                            تسجيل دفعة
                          </Button>
                        </div>
                      ))}
                    <div className="mt-3 grid gap-2">
                      <Input
                        placeholder="رقم الفاتورة"
                        value={invoice.number}
                        onChange={(e) => setInvoice({ ...invoice, number: e.target.value })}
                      />
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="المجموع €"
                        value={invoice.total}
                        onChange={(e) => setInvoice({ ...invoice, total: e.target.value })}
                      />
                      <Input
                        type="date"
                        value={invoice.due}
                        onChange={(e) => setInvoice({ ...invoice, due: e.target.value })}
                      />
                      <Input
                        type="file"
                        onChange={(e) =>
                          setInvoice({
                            ...invoice,
                            file: e.target.files?.[0]?.name ?? "",
                            source: "upload",
                          })
                        }
                      />
                      <select
                        className="rounded-md border px-2 py-2"
                        value={invoice.source}
                        onChange={(e) => setInvoice({ ...invoice, source: e.target.value })}
                      >
                        <option value="upload">رفع فاتورة شراء</option>
                        <option value="email">وصلت لإيميل المنصة</option>
                        <option value="manual">يدوي</option>
                      </select>
                      <Button
                        size="sm"
                        onClick={() =>
                          act(async () => {
                            const { error } = await db.from("supplier_invoices").insert({
                              organization_id: d!.orgId,
                              supplier_id: s.id,
                              invoice_number: invoice.number,
                              total_cents: cents(invoice.total),
                              due_date: invoice.due || null,
                              file_name: invoice.file || null,
                              source: invoice.source,
                            });
                            if (error) throw new Error(error.message);
                          })
                        }
                      >
                        تثبيت الفاتورة
                      </Button>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          ),
        ])}
      </Table>
    </Page>
  );
}
