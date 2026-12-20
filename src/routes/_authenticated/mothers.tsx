import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Page, Card, Table, Empty, Tag } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  childQuantity,
  childSku,
  compositeQuantity,
  marginState,
  motherAvailableQty,
  needsReorder,
  toCsv,
  transferPlan,
  type MotherLike,
} from "@/lib/warehouse-study";

// New study tables are not in generated types yet.
const db = supabase as unknown as {
  rpc: (n: string) => Promise<{ data: string | null; error: { message: string } | null }>;
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

export const Route = createFileRoute("/_authenticated/mothers")({
  head: () => ({ meta: [{ title: "المنتجات والأمّيات · QNAN" }] }),
  component: MothersPage,
});

type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const cents = (v: unknown) => (v == null || v === "" ? null : Math.round(Number(v) * 100));
const eur = (v?: number | null) => (v == null ? "—" : `€${(v / 100).toFixed(2)}`);

async function loadAll() {
  const { data: orgId, error } = await db.rpc("current_org_id");
  if (error) throw new Error(error.message);
  const [m, c, comp, sup] = await Promise.all([
    db
      .from("mother_products")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(1000),
    db.from("mother_child_offers").select("*").eq("organization_id", orgId).limit(5000),
    db.from("mother_composite_lines").select("*").eq("organization_id", orgId).limit(5000),
    db.from("suppliers").select("*").eq("organization_id", orgId).order("name"),
  ]);
  for (const r of [m, c, comp, sup]) if (r.error) throw new Error(r.error.message);
  return {
    orgId: orgId as string,
    mothers: (m.data ?? []) as Row[],
    children: (c.data ?? []) as Row[],
    composite: (comp.data ?? []) as Row[],
    suppliers: (sup.data ?? []) as Row[],
  };
}

function asMother(r: Row): MotherLike {
  return {
    id: r.id,
    platformCode: r.platform_code,
    sku: r.sku,
    name: r.name,
    kind: r.kind,
    status: r.status,
    onHand: r.on_hand ?? 0,
    reserved: r.reserved ?? 0,
    safetyBuffer: r.safety_buffer ?? 0,
    basePriceCents: r.base_price_cents,
    purchasePriceCents: r.purchase_price_cents,
    shippingCents: r.shipping_cents,
    commissionCents: r.commission_cents,
    marginTargetBps: r.margin_target_bps,
    reorderPoint: r.reorder_point,
  };
}

function MothersPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["mothers-study"], queryFn: loadAll });
  const [search, setSearch] = useState(
    () => new URLSearchParams(window.location.search).get("search") ?? "",
  );
  const [filter, setFilter] = useState(
    () => new URLSearchParams(window.location.search).get("filter") ?? "all",
  );
  const [sort, setSort] = useState("created");
  const [store, setStore] = useState("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    sku: "",
    qty: "0",
    price: "",
    purchase: "",
    supplier: "",
    location: "",
    color: "",
    size: "",
  });
  const [childForm, setChildForm] = useState({ ean: "", account: "IBBO", pieces: "1", price: "" });
  const [compForm, setCompForm] = useState({ code: "", qty: "1" });

  const data = q.data;
  const mothers = useMemo(() => data?.mothers ?? [], [data]);
  const children = useMemo(() => data?.children ?? [], [data]);
  const byId = useMemo(() => new Map(mothers.map((m) => [m.id, m])), [mothers]);
  const kidsOf = (id: string) => children.filter((c) => c.mother_id === id);
  const compQty = (m: Row) =>
    compositeQuantity(
      (data?.composite ?? [])
        .filter((l) => l.composite_mother_id === m.id)
        .map((l) => ({
          mother: asMother(
            byId.get(l.component_mother_id) ?? {
              id: l.component_mother_id,
              sku: "",
              name: "",
              on_hand: 0,
            },
          ),
          qtyPerUnit: l.qty_per_unit,
        })),
    );
  const qtyOf = (m: Row) => (m.kind === "composite" ? compQty(m) : motherAvailableQty(asMother(m)));

  const rows = mothers
    .filter((m) => {
      const kids = kidsOf(m.id);
      const ms = marginState(asMother(m));
      if (filter === "active" && m.status !== "active") return false;
      if (filter === "paused" && m.status !== "paused") return false;
      if (filter === "zero" && qtyOf(m) !== 0) return false;
      if (filter === "red" && ms.state !== "red") return false;
      if (filter === "review" && ms.state !== "review") return false;
      if (filter === "composite" && m.kind !== "composite") return false;
      const avail = qtyOf(m);
      if (filter === "reorder" && !(avail > 0 && avail <= (m.reorder_point ?? 0))) return false;
      if (
        filter === "alerts" &&
        !(ms.state === "review" || avail === 0 || (avail > 0 && avail <= (m.reorder_point ?? 0)))
      )
        return false;
      if (store !== "all" && !kids.some((k) => (k.store_name ?? k.seller_account) === store))
        return false;
      const s = search.trim().toLowerCase();
      return (
        !s ||
        `${m.name} ${m.sku} ${m.platform_code ?? ""} ${kids.map((k) => k.ean).join(" ")}`
          .toLowerCase()
          .includes(s)
      );
    })
    .sort((a, b) =>
      sort === "qty_desc"
        ? qtyOf(b) - qtyOf(a)
        : sort === "qty_asc"
          ? qtyOf(a) - qtyOf(b)
          : sort === "name"
            ? String(a.name).localeCompare(String(b.name))
            : String(b.created_at).localeCompare(String(a.created_at)),
    );

  const stores = [
    ...new Set(children.map((c) => c.store_name ?? c.seller_account).filter(Boolean)),
  ];
  const invalidate = () => qc.invalidateQueries({ queryKey: ["mothers-study"] });
  const run = useMutation({
    mutationFn: async (fn: () => Promise<void>) => fn(),
    onSuccess: () => {
      toast.success("تم");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const act = (fn: () => Promise<void>) => run.mutate(fn);
  async function log(motherId: string, event: string, detail: string, childId?: string) {
    await db.from("mother_activity").insert({
      organization_id: data!.orgId,
      mother_id: motherId,
      child_offer_id: childId ?? null,
      event,
      detail,
    });
  }

  async function createMother() {
    if (!form.name || !form.sku) throw new Error("الاسم وSKU مطلوبان");
    const { data: m, error } = await db
      .from("mother_products")
      .insert({
        organization_id: data!.orgId,
        name: form.name,
        sku: form.sku,
        on_hand: Number(form.qty || 0),
        base_price_cents: cents(form.price),
        purchase_price_cents: cents(form.purchase),
        supplier_id: form.supplier || null,
        warehouse_location: form.location || null,
        color: form.color || null,
        size_label: form.size || null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    // Mother + child created together; mother mirrors child first.
    const { error: ce } = await db.from("mother_child_offers").insert({
      organization_id: data!.orgId,
      mother_id: m.id,
      ean: childForm.ean || "00000000",
      seller_account: childForm.account || "IBBO",
      pieces_from_mother: 1,
      child_sku: m.sku,
      bol_name: form.name,
      price_cents: cents(form.price),
      mapping_status: childForm.ean ? "CONFIRMED" : "PENDING",
    });
    if (ce) throw new Error(ce.message);
    await log(m.id, "create", "أم وولد أُنشئا معاً");
    setForm({
      name: "",
      sku: "",
      qty: "0",
      price: "",
      purchase: "",
      supplier: "",
      location: "",
      color: "",
      size: "",
    });
  }

  async function addChild(m: Row) {
    const pieces = Math.max(1, Number(childForm.pieces || 1));
    const existing = children.find(
      (c) => c.ean === childForm.ean && c.seller_account === childForm.account,
    );
    if (existing && existing.mother_id && existing.mother_id !== m.id) {
      const oldKids = kidsOf(existing.mother_id).map((k) => ({
        id: k.id,
        motherId: k.mother_id,
        ean: k.ean,
        sellerAccount: k.seller_account,
        piecesFromMother: k.pieces_from_mother,
      }));
      const plan = transferPlan(oldKids, existing.id);
      if (
        !confirm(
          `هذا EAN تحت أمية أخرى (${byId.get(existing.mother_id)?.platform_code ?? ""}). نقل الولد لهذه الأمية؟${plan.needsConfirmation ? " عندها أكثر من ولد." : ""}`,
        )
      )
        return;
      const { error } = await db
        .from("mother_child_offers")
        .update({
          mother_id: m.id,
          pieces_from_mother: pieces,
          child_sku: childSku(m.sku, pieces),
        })
        .eq("id", existing.id);
      if (error) throw new Error(error.message);
      if (plan.retireOldMother)
        await db
          .from("mother_products")
          .update({ status: "retired", active: false, retired_at: new Date().toISOString() })
          .eq("id", existing.mother_id);
      await log(
        m.id,
        "transfer_child",
        `نُقل ${existing.ean} من ${existing.mother_id}`,
        existing.id,
      );
      return;
    }
    const { data: child, error } = await db
      .from("mother_child_offers")
      .insert({
        organization_id: data!.orgId,
        mother_id: m.id,
        ean: childForm.ean,
        seller_account: childForm.account,
        pieces_from_mother: pieces,
        child_sku: childSku(m.sku, pieces),
        price_cents: cents(childForm.price),
        mapping_status: "CONFIRMED",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await db
      .from("mother_recipe_lines")
      .insert({ child_offer_id: child.id, mother_id: m.id, qty_per_unit: pieces });
    await log(m.id, "add_child", `أُضيف ${childForm.ean} ×${pieces}`, child.id);
  }

  async function detach(m: Row, child: Row) {
    if (!confirm("فك الولد ليصبح أمية برقم منصة وSKU جديدين؟")) return;
    const { data: nm, error } = await db
      .from("mother_products")
      .insert({
        organization_id: data!.orgId,
        name: child.bol_name ?? m.name,
        sku: `${m.sku}-${Date.now().toString().slice(-6)}`,
        on_hand: 0,
        origin_mother_id: m.id,
        image_url: child.bol_image_url,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    await db
      .from("mother_child_offers")
      .update({ mother_id: nm.id, pieces_from_mother: 1, child_sku: nm.sku })
      .eq("id", child.id);
    await log(m.id, "detach_child", `فُك ${child.ean} إلى ${nm.platform_code}`, child.id);
  }

  async function makeComposite(m: Row) {
    const comp = mothers.find(
      (x) => x.platform_code === compForm.code.trim() || x.name === compForm.code.trim(),
    );
    if (!comp) throw new Error("لم أجد أمية بهذا الرقم/الاسم");
    const { error } = await db.from("mother_composite_lines").insert({
      organization_id: data!.orgId,
      composite_mother_id: m.id,
      component_mother_id: comp.id,
      qty_per_unit: Math.max(1, Number(compForm.qty || 1)),
    });
    if (error) throw new Error(error.message);
    await db
      .from("mother_products")
      .update({ kind: "composite", on_hand: 0, reserved: 0 })
      .eq("id", m.id);
    await log(m.id, "composite_add", `${comp.platform_code} ×${compForm.qty}`);
  }

  function exportCsv() {
    const csv = toCsv(
      ["platform_code", "sku", "name", "kind", "status", "qty", "location"],
      rows.map((m) => [
        m.platform_code,
        m.sku,
        m.name,
        m.kind,
        m.status,
        qtyOf(m),
        m.warehouse_location ?? "",
      ]),
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "mothers.csv";
    a.click();
  }

  if (q.isLoading) return <Page title="المنتجات والأمّيات">جارٍ التحميل…</Page>;
  if (q.error)
    return (
      <Page title="المنتجات والأمّيات">
        <Card>
          خطأ: {(q.error as Error).message} — تأكد أن migration الدفعة الأولى مطبقة على staging.
        </Card>
      </Page>
    );

  return (
    <Page
      title="المنتجات والأمّيات"
      intro="الأمية مصدر الكمية والهوية، الأولاد مرايتها بكل القنوات بنفس الكمية. المجمعة اسم وأكواد فقط."
    >
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Card>
          نشطة: <b>{mothers.filter((m) => m.status === "active").length}</b>
        </Card>
        <Card>
          صفر: <b>{mothers.filter((m) => qtyOf(m) === 0).length}</b>
        </Card>
        <Card>
          لازم مراجعة:{" "}
          <b>{mothers.filter((m) => marginState(asMother(m)).state === "review").length}</b>
        </Card>
        <Card>
          أحمر هامش: <b>{mothers.filter((m) => marginState(asMother(m)).state === "red").length}</b>
        </Card>
      </div>

      <Card className="mb-4">
        <h2 className="mb-3 font-semibold">إضافة منتج (أم + ولد معاً)</h2>
        <div className="grid gap-2 sm:grid-cols-4">
          <Input
            placeholder="اسم الأمية"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            placeholder="SKU"
            value={form.sku}
            onChange={(e) => setForm({ ...form, sku: e.target.value })}
          />
          <Input
            placeholder="العدد الأساسي"
            type="number"
            value={form.qty}
            onChange={(e) => setForm({ ...form, qty: e.target.value })}
          />
          <Input
            placeholder="السعر الأساسي €"
            type="number"
            step="0.01"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
          />
          <Input
            placeholder="سعر الشراء € (من تاجر)"
            type="number"
            step="0.01"
            value={form.purchase}
            onChange={(e) => setForm({ ...form, purchase: e.target.value })}
          />
          <select
            className="rounded-md border px-2"
            value={form.supplier}
            onChange={(e) => setForm({ ...form, supplier: e.target.value })}
          >
            <option value="">اختر التاجر</option>
            {(data?.suppliers ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Input
            placeholder="موقع المستودع"
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
          />
          <Input
            placeholder="EAN الولد الأول"
            value={childForm.ean}
            onChange={(e) => setChildForm({ ...childForm, ean: e.target.value })}
          />
          <Input
            placeholder="اللون"
            value={form.color}
            onChange={(e) => setForm({ ...form, color: e.target.value })}
          />
          <Input
            placeholder="المقاس"
            value={form.size}
            onChange={(e) => setForm({ ...form, size: e.target.value })}
          />
          <Button onClick={() => act(createMother)}>إنشاء أم وولد</Button>
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="بحث برقم الأمية/SKU/EAN/الاسم"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="rounded-md border px-2"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {[
            ["all", "الكل"],
            ["active", "نشط"],
            ["paused", "موقوف"],
            ["zero", "صفر"],
            ["red", "أحمر"],
            ["review", "لازم مراجعة"],
            ["composite", "مجمعة"],
            ["reorder", "إعادة طلب قريب"],
            ["alerts", "كل التنبيهات"],
          ].map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select
          className="rounded-md border px-2"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="created">تاريخ الإنشاء</option>
          <option value="qty_desc">الأكثر كمية/مبيعاً</option>
          <option value="qty_asc">الأقل</option>
          <option value="name">الاسم</option>
        </select>
        <select
          className="rounded-md border px-2"
          value={store}
          onChange={(e) => setStore(e.target.value)}
        >
          <option value="all">كل المتاجر</option>
          {stores.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <Button variant="outline" onClick={exportCsv}>
          تصدير
        </Button>
        <Button
          variant="outline"
          disabled={!picked.length}
          onClick={() =>
            confirm("إيقاف المحدد؟") &&
            act(async () => {
              const { error } = await db
                .from("mother_products")
                .update({ status: "paused", active: false })
                .in("id", picked);
              if (error) throw new Error(error.message);
            })
          }
        >
          إيقاف جماعي
        </Button>
        <Button
          variant="outline"
          disabled={!picked.length}
          onClick={() =>
            act(async () => {
              const { error } = await db
                .from("mother_products")
                .update({ status: "active", active: true })
                .in("id", picked);
              if (error) throw new Error(error.message);
            })
          }
        >
          تفعيل جماعي
        </Button>
      </div>

      <Table
        head={["", "الأمية", "رقم المنصة", "SKU", "الكمية", "الأولاد", "الهامش", "الحالة", "⋯"]}
      >
        {rows.length === 0 && <Empty cols={9} text="لا أمّيات بعد" />}
        {rows.map((m) => {
          const kids = kidsOf(m.id);
          const ms = marginState(asMother(m));
          const open = openId === m.id;
          return [
            <tr
              key={m.id}
              className={
                ms.state === "red"
                  ? "bg-destructive/5"
                  : ms.state === "review"
                    ? "bg-warning/10"
                    : ""
              }
            >
              <td className="px-3 py-3">
                <input
                  type="checkbox"
                  checked={picked.includes(m.id)}
                  onChange={(e) =>
                    setPicked(
                      e.target.checked ? [...picked, m.id] : picked.filter((x) => x !== m.id),
                    )
                  }
                />
              </td>
              <td className="px-4 py-3">
                <button
                  className="font-medium underline"
                  onClick={() => setOpenId(open ? null : m.id)}
                >
                  {m.name}
                </button>
                {m.kind === "composite" && <Tag tone="warning">أمية مجمعة</Tag>}
                {needsReorder(asMother(m)) && m.kind !== "composite" && (
                  <Tag tone="danger">إعادة طلب</Tag>
                )}
                <div className="text-xs text-muted-foreground">
                  {m.warehouse_location ?? "بلا موقع"} {m.color ?? ""} {m.size_label ?? ""}
                </div>
              </td>
              <td className="px-4 py-3 num" dir="ltr">
                {m.platform_code ?? "—"}
              </td>
              <td className="px-4 py-3 num" dir="ltr">
                {m.sku}
              </td>
              <td className="px-4 py-3 num font-semibold">{qtyOf(m)}</td>
              <td className="px-4 py-3 text-xs">
                {kids.length} ولد:{" "}
                {kids.map((k) => `${k.store_name ?? k.seller_account}/${k.ean}`).join("، ") || "—"}
              </td>
              <td className="px-4 py-3">
                {ms.state === "red" ? (
                  <Tag tone="danger">أحمر {eur(ms.marginCents)}</Tag>
                ) : ms.state === "review" ? (
                  <Tag tone="warning">لازم مراجعة</Tag>
                ) : (
                  <Tag tone="success">{eur(ms.marginCents)}</Tag>
                )}
              </td>
              <td className="px-4 py-3">
                {qtyOf(m) === 0
                  ? "صفر مخزون"
                  : m.status === "paused"
                    ? "موقوف"
                    : m.status === "retired"
                      ? "متقاعدة"
                      : "نشط"}
              </td>
              <td className="px-4 py-3">
                <details>
                  <summary className="cursor-pointer text-lg">⋯</summary>
                  <div className="grid gap-1 text-xs">
                    {ms.errors.map((e) => (
                      <span key={e} className="text-destructive">
                        {e}
                      </span>
                    ))}
                    <button
                      onClick={() =>
                        act(async () => {
                          await db
                            .from("mother_products")
                            .update({
                              status: m.status === "paused" ? "active" : "paused",
                              active: m.status === "paused",
                            })
                            .eq("id", m.id);
                        })
                      }
                    >
                      {m.status === "paused" ? "تفعيل" : "إيقاف"}
                    </button>
                    <button onClick={() => setOpenId(m.id)}>ربط كبندل/مجمعة</button>
                  </div>
                </details>
              </td>
            </tr>,
            open && (
              <tr key={`${m.id}-open`}>
                <td colSpan={9} className="bg-muted/30 px-4 py-4">
                  <div className="grid gap-4 lg:grid-cols-2">
                    <div>
                      <h3 className="mb-2 font-semibold">الأولاد (قطع=1) والمتغيرات (قطع&gt;1)</h3>
                      {kids.map((k) => (
                        <div
                          key={k.id}
                          className="flex flex-wrap items-center gap-2 border-b py-2 text-sm"
                        >
                          <span dir="ltr">{k.ean}</span>
                          <span>{k.bol_name ?? ""}</span>
                          <span dir="ltr">
                            {k.child_sku ?? childSku(m.sku, k.pieces_from_mother)}
                          </span>
                          <span>{k.store_name ?? k.seller_account}</span>
                          <span>
                            قطع {k.pieces_from_mother} · كمية{" "}
                            {m.kind === "composite"
                              ? Math.floor(qtyOf(m) / k.pieces_from_mother)
                              : childQuantity(asMother(m), k.pieces_from_mother)}
                          </span>
                          <span>{eur(k.price_cents)}</span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              act(async () => {
                                await db
                                  .from("mother_child_offers")
                                  .update({ paused: !k.paused })
                                  .eq("id", k.id);
                              })
                            }
                          >
                            {k.paused ? "تفعيل بيع" : "إيقاف بيع"}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => act(() => detach(m, k))}>
                            فك/إزالة من الأمية
                          </Button>
                        </div>
                      ))}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Input
                          className="max-w-40"
                          placeholder="EAN أو رقم منصة"
                          value={childForm.ean}
                          onChange={(e) => setChildForm({ ...childForm, ean: e.target.value })}
                        />
                        <Input
                          className="max-w-32"
                          placeholder="الحساب"
                          value={childForm.account}
                          onChange={(e) => setChildForm({ ...childForm, account: e.target.value })}
                        />
                        <Input
                          className="max-w-24"
                          placeholder="قطع"
                          type="number"
                          value={childForm.pieces}
                          onChange={(e) => setChildForm({ ...childForm, pieces: e.target.value })}
                        />
                        <Input
                          className="max-w-28"
                          placeholder="سعر الولد €"
                          type="number"
                          step="0.01"
                          value={childForm.price}
                          onChange={(e) => setChildForm({ ...childForm, price: e.target.value })}
                        />
                        <Button size="sm" onClick={() => act(() => addChild(m))}>
                          إضافة منتج فرعي
                        </Button>
                      </div>
                    </div>
                    <div>
                      <h3 className="mb-2 font-semibold">مكونات المجمعة / بنادل مربوطة</h3>
                      {(data?.composite ?? [])
                        .filter((l) => l.composite_mother_id === m.id)
                        .map((l) => (
                          <div key={l.component_mother_id} className="border-b py-2 text-sm">
                            {byId.get(l.component_mother_id)?.name} (
                            {byId.get(l.component_mother_id)?.platform_code}) ×{l.qty_per_unit}
                          </div>
                        ))}
                      {(data?.composite ?? [])
                        .filter((l) => l.component_mother_id === m.id)
                        .map((l) => (
                          <div key={l.composite_mother_id} className="border-b py-2 text-sm">
                            مربوط ببندل: {byId.get(l.composite_mother_id)?.name} (
                            {byId.get(l.composite_mother_id)?.platform_code}) يأخذ {l.qty_per_unit}
                          </div>
                        ))}
                      <div className="mt-3 flex gap-2">
                        <Input
                          placeholder="رقم أمية أو اسم"
                          value={compForm.code}
                          onChange={(e) => setCompForm({ ...compForm, code: e.target.value })}
                        />
                        <Input
                          className="max-w-24"
                          type="number"
                          placeholder="عدد"
                          value={compForm.qty}
                          onChange={(e) => setCompForm({ ...compForm, qty: e.target.value })}
                        />
                        <Button size="sm" onClick={() => act(() => makeComposite(m))}>
                          ربط كبندل وتأكيد
                        </Button>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        سعر أساسي {eur(m.base_price_cents)} · شراء {eur(m.purchase_price_cents)} ·
                        شحن {eur(m.shipping_cents)} · عمولة {eur(m.commission_cents)} · موقع{" "}
                        {m.warehouse_location ?? "—"}
                      </p>
                    </div>
                  </div>
                </td>
              </tr>
            ),
          ];
        })}
      </Table>
    </Page>
  );
}
