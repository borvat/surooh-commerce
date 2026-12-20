import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Boxes,
  ChevronLeft,
  CircleHelp,
  Clock3,
  Flame,
  LayoutGrid,
  Package,
  Plus,
  RefreshCcw,
  Search,
  Settings,
  Share2,
  ShoppingCart,
  TrendingUp,
  TriangleAlert,
  Users,
  Wallet,
  BarChart3,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { aggregateByMother, isLate, marginState } from "@/lib/warehouse-study";

const db = supabase as unknown as {
  rpc: (n: string) => Promise<{ data: string | null; error: { message: string } | null }>;
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};
type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "الرئيسية · منصتي" }] }),
  component: HomePage,
});

async function loadHome() {
  const { data: orgId, error } = await db.rpc("current_org_id");
  if (error) throw new Error(error.message);
  const [o, l, m] = await Promise.all([
    db
      .from("order_workflow")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(1000),
    db.from("order_workflow_lines").select("*").eq("organization_id", orgId).limit(5000),
    db.from("mother_products").select("*").eq("organization_id", orgId).limit(1000),
  ]);
  for (const r of [o, l, m]) if (r.error) throw new Error(r.error.message);
  return {
    orders: (o.data ?? []) as Row[],
    lines: (l.data ?? []) as Row[],
    mothers: (m.data ?? []) as Row[],
  };
}

const eur = (cents: number) =>
  `€ ${(cents / 100).toLocaleString("nl-NL", { maximumFractionDigits: 0 })}`;
const num = (v: number) => v.toLocaleString("ar-EG");

function HomePage() {
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["home-approved"], queryFn: loadHome });
  const orders = q.data?.orders ?? [];
  const lines = q.data?.lines ?? [];
  const mothers = q.data?.mothers ?? [];
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const yStart = new Date(start);
  yStart.setDate(yStart.getDate() - 1);
  const today = orders.filter((o) => new Date(o.created_at) >= start);
  const yesterday = orders.filter(
    (o) => new Date(o.created_at) >= yStart && new Date(o.created_at) < start,
  );
  const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
  const sales = today.reduce((s, o) => s + (o.amount_cents ?? 0), 0);
  const salesY = yesterday.reduce((s, o) => s + (o.amount_cents ?? 0), 0);
  const profitRows = today.filter((o) => o.profit_cents != null);
  const profit = profitRows.reduce((s, o) => s + o.profit_cents, 0);
  const late = orders.filter((o) => isLate(o.ship_by, o.stage));
  const inProgress = today.filter(
    (o) => !["delivered", "cancelled", "returned"].includes(o.stage),
  ).length;
  const best = aggregateByMother(
    lines
      .filter((l) => new Date(l.created_at) >= start)
      .map((l) => ({
        motherId: l.mother_id ?? l.product_name,
        quantity: l.final_pieces ?? l.order_qty * l.pieces_per_offer,
        amountCents: l.amount_cents,
      })),
  ).slice(0, 5);
  const motherById = new Map(mothers.map((m) => [m.id, m]));
  const lineByMother = new Map<string, Row>();
  for (const l of lines)
    if (!lineByMother.has(l.mother_id ?? l.product_name))
      lineByMother.set(l.mother_id ?? l.product_name, l);
  const review = mothers.filter(
    (m) =>
      m.kind !== "composite" &&
      marginState({
        id: m.id,
        sku: m.sku,
        name: m.name,
        kind: m.kind,
        onHand: m.on_hand ?? 0,
        basePriceCents: m.base_price_cents,
        purchasePriceCents: m.purchase_price_cents,
        shippingCents: m.shipping_cents,
        commissionCents: m.commission_cents,
      }).state === "review",
  );
  const zero = mothers.filter(
    (m) => m.kind !== "composite" && (m.on_hand ?? 0) - (m.reserved ?? 0) <= 0,
  );
  const reorder = mothers.filter(
    (m) =>
      m.kind !== "composite" &&
      (m.on_hand ?? 0) > 0 &&
      (m.on_hand ?? 0) - (m.reserved ?? 0) <= (m.reorder_point ?? 0),
  );
  const alertCount = review.length + zero.length + reorder.length;
  const dateLabel = new Intl.DateTimeFormat("ar", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
  const kpis = [
    {
      label: "طلبات اليوم",
      value: num(today.length),
      delta: pct(today.length, yesterday.length),
      foot: `${num(inProgress)} قيد التنفيذ الآن`,
      Icon: ShoppingCart,
      tint: "bg-blue-50 text-blue-600",
    },
    {
      label: "مبيعات اليوم",
      value: eur(sales),
      delta: pct(sales, salesY),
      foot: "من جميع القنوات",
      Icon: Wallet,
      tint: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "الربح اليوم",
      value: profitRows.length ? eur(profit) : "غير مثبت",
      delta: null,
      foot:
        sales > 0 && profitRows.length
          ? `هامش الربح ${Math.round((profit / sales) * 100)}%`
          : "يحتاج سعر شراء ومصاريف",
      Icon: TrendingUp,
      tint: "bg-violet-50 text-violet-600",
    },
    {
      label: "طلبات متأخرة",
      value: num(late.length),
      delta: null,
      foot: late.length ? "تحتاج متابعة" : "لا تأخير اليوم",
      Icon: Clock3,
      tint: "bg-red-50 text-red-600",
      danger: true,
    },
  ];
  const shortcuts = [
    {
      to: "/mothers",
      label: "المنتجات",
      sub: "إدارة الكتالوج والمخزون",
      Icon: Package,
      tint: "bg-blue-50 text-blue-600",
    },
    {
      to: "/order-flow",
      label: "الطلبات",
      sub: "متابعة ومعالجة الطلبيات",
      Icon: ShoppingCart,
      tint: "bg-sky-50 text-sky-600",
    },
    {
      to: "/channels",
      label: "القنوات",
      sub: "ربط المتاجر",
      Icon: Share2,
      tint: "bg-violet-50 text-violet-600",
    },
    {
      to: "/traders",
      label: "العملاء",
      sub: "بيانات التجار",
      Icon: Users,
      tint: "bg-emerald-50 text-emerald-600",
    },
    {
      to: "/finance",
      label: "التقارير",
      sub: "تحليلات الأداء",
      Icon: BarChart3,
      tint: "bg-orange-50 text-orange-500",
    },
    {
      to: "/warehouse",
      label: "المخزون",
      sub: "الأرصدة والتنبيهات",
      Icon: Boxes,
      tint: "bg-teal-50 text-teal-600",
    },
    {
      to: "/settings",
      label: "الإعدادات",
      sub: "ضبط النظام",
      Icon: Settings,
      tint: "bg-slate-100 text-slate-600",
    },
  ] as const;

  return (
    <div className="min-h-screen bg-[#f3f6fc] px-4 py-5 text-[#10204a] md:px-8">
      <div className="mx-auto max-w-[1500px]">
        <header className="flex flex-wrap items-start gap-4">
          <div className="min-w-56">
            <div className="text-sm font-semibold text-slate-500">الرئيسية</div>
            <h1 className="mt-1 text-4xl font-extrabold">لوحة اليوم</h1>
            <p className="mt-2 text-sm text-slate-500">
              نظرة سريعة على أداء متجرك اليوم من جميع القنوات في مكان واحد
            </p>
          </div>
          <label className="mx-auto mt-8 flex w-full max-w-xl items-center gap-2 rounded-xl border bg-white px-4 py-3 shadow-sm lg:w-auto lg:flex-1">
            <Search className="h-5 w-5 text-blue-600" />
            <input
              className="w-full bg-transparent text-sm outline-none"
              placeholder="ابحث عن منتج، أمية، SKU، EAN..."
            />
            <kbd className="rounded border bg-slate-50 px-2 text-xs text-slate-400">⌘K</kbd>
          </label>
          <div className="mt-2 flex items-center gap-4">
            <CircleHelp className="h-6 w-6 text-blue-600" />
            <span className="relative">
              <Bell className="h-6 w-6 text-blue-700" />
              {alertCount > 0 && (
                <i className="absolute -top-1 -left-1 h-2.5 w-2.5 rounded-full bg-red-500" />
              )}
            </span>
            <div className="border-s ps-4">
              <div className="max-w-40 truncate text-sm font-bold" dir="ltr">
                {me?.email ?? "المشرف"}
              </div>
              <div className="text-xs text-slate-500">مدير النظام</div>
            </div>
          </div>
        </header>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            to="/order-flow"
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 font-bold text-white shadow"
          >
            <Plus className="h-5 w-5" /> إضافة طلب
          </Link>
          <div className="rounded-xl border bg-white px-5 py-3 text-sm font-semibold shadow-sm">
            اليوم: {dateLabel}
          </div>
          {q.isLoading && <span className="text-sm text-slate-500">جارٍ التحميل…</span>}
          {q.error && <span className="text-sm text-red-600">{(q.error as Error).message}</span>}
        </div>

        <section className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((k) => (
            <article
              key={k.label}
              className={`rounded-2xl border p-5 shadow-sm ${k.danger ? "border-red-100 bg-red-50/70" : "bg-white"}`}
            >
              <div className="flex items-start justify-between">
                <div className="font-bold">{k.label}</div>
                <span className={`rounded-xl p-2.5 ${k.tint}`}>
                  <k.Icon className="h-6 w-6" />
                </span>
              </div>
              <div className={`mt-3 text-4xl font-extrabold ${k.danger ? "text-red-600" : ""}`}>
                {k.value}
              </div>
              {k.delta != null && (
                <span className="mt-2 inline-block rounded-lg bg-emerald-50 px-2 py-1 text-sm font-bold text-emerald-600">
                  ↑ {num(Math.abs(k.delta))}%
                </span>
              )}
              <div className="mt-3 border-t pt-3 text-sm text-slate-500">
                {k.danger && late.length ? (
                  <span className="rounded-lg bg-red-600 px-3 py-1 font-bold text-white">
                    {k.foot}
                  </span>
                ) : (
                  k.foot
                )}
              </div>
            </article>
          ))}
        </section>

        <section className="mt-5 grid items-start gap-5 xl:grid-cols-[1.65fr_1fr]">
          <article className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-2xl font-extrabold">
                  <Flame className="text-orange-500" /> الأكثر مبيعاً اليوم
                </h2>
                <p className="mt-1 text-sm text-slate-500">حسب الكمية المباعة</p>
              </div>
              <Link to="/order-flow" className="flex items-center gap-1 font-bold text-blue-600">
                عرض الكل <ChevronLeft className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-4 divide-y">
              {best.length === 0 && (
                <p className="py-14 text-center text-slate-500">
                  لا مبيعات اليوم بعد — ستظهر هنا أكثر المنتجات مبيعاً من الأمّية.
                </p>
              )}
              {best.map((b, i) => {
                const m = motherById.get(b.motherId);
                const l = lineByMother.get(b.motherId);
                const img = m?.image_url ?? l?.image_url;
                const max = best[0]?.quantity || 1;
                return (
                  <div key={b.motherId} className="flex items-center gap-4 py-4">
                    <span
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full font-extrabold text-white ${i === 0 ? "bg-orange-500" : "bg-slate-400"}`}
                    >
                      {num(i + 1)}
                    </span>
                    {img ? (
                      <img src={img} alt="" className="h-16 w-16 rounded-xl border object-cover" />
                    ) : (
                      <span className="grid h-16 w-16 place-items-center rounded-xl border bg-slate-50">
                        <Package className="text-slate-400" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">
                        {m?.name ?? l?.product_name ?? b.motherId}
                      </div>
                      <div className="text-sm text-slate-500">
                        {m?.platform_code ?? l?.platform_code ?? ""} {m?.sku ? `· ${m.sku}` : ""}
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${Math.max(8, (b.quantity / max) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div className="text-center">
                      <div className="rounded-lg bg-slate-100 px-3 py-1 font-extrabold">
                        {num(b.quantity)}
                      </div>
                      <div className="text-xs text-slate-500">قطعة</div>
                    </div>
                    <div className="min-w-24 text-left font-extrabold">{eur(b.amountCents)}</div>
                  </div>
                );
              })}
            </div>
            {best.length > 0 && (
              <div className="rounded-xl bg-emerald-50 px-4 py-3 font-bold text-emerald-700">
                إجمالي مبيعات أفضل {num(best.length)} منتجات:{" "}
                {eur(best.reduce((s, b) => s + b.amountCents, 0))}
              </div>
            )}
          </article>

          <article className="rounded-2xl border bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-2xl font-extrabold">
              <Bell className="text-red-500" /> تنبيهات تحتاج مراجعة
              {alertCount > 0 && (
                <span className="rounded-full bg-red-500 px-2 text-sm text-white">
                  {num(alertCount)}
                </span>
              )}
            </h2>
            <AlertGroup
              title="تحتاج مراجعة"
              count={review.length}
              tone="amber"
              Icon={TriangleAlert}
              rows={review.slice(0, 3).map((m) => ({
                id: m.id,
                title: m.name,
                sub: "لازم مراجعة — سعر شراء أو مصاريف ناقصة",
              }))}
            />
            <AlertGroup
              title="صفر مخزون"
              count={zero.length}
              tone="red"
              Icon={Package}
              rows={zero.slice(0, 2).map((m) => ({
                id: m.id,
                title: m.name,
                sub: "نفد المخزون",
                action: "إعادة الطلب",
              }))}
            />
            <AlertGroup
              title="إعادة طلب قريب"
              count={reorder.length}
              tone="blue"
              Icon={RefreshCcw}
              rows={reorder.slice(0, 2).map((m) => ({
                id: m.id,
                title: m.name,
                sub: `متبقي ${num(Math.max(0, (m.on_hand ?? 0) - (m.reserved ?? 0)))} قطع`,
                action: "طلب الآن",
              }))}
            />
            {alertCount === 0 && (
              <p className="py-10 text-center text-slate-500">لا تنبيهات — كل الأمّيات جاهزة.</p>
            )}
            <Link
              to="/mothers"
              className="mt-4 flex items-center justify-center gap-1 font-bold text-blue-600"
            >
              عرض جميع التنبيهات <ChevronLeft className="h-4 w-4" />
            </Link>
          </article>
        </section>

        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-2xl font-extrabold">
              <LayoutGrid className="text-blue-600" /> اختصارات للأقسام
            </h2>
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-500">
              <Settings className="h-4 w-4" /> تخصيص الاختصارات
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
            {shortcuts.map((s) => (
              <Link
                key={s.label}
                to={s.to}
                className="rounded-2xl border bg-white p-5 shadow-sm transition hover:border-blue-300"
              >
                <span className={`inline-grid rounded-2xl p-3 ${s.tint}`}>
                  <s.Icon className="h-7 w-7" />
                </span>
                <div className="mt-3 text-lg font-extrabold">{s.label}</div>
                <div className="text-sm text-slate-500">{s.sub}</div>
                <ChevronLeft className="mt-3 h-4 w-4 text-slate-400" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function AlertGroup({
  title,
  count,
  tone,
  Icon,
  rows,
}: {
  title: string;
  count: number;
  tone: "amber" | "red" | "blue";
  Icon: typeof Bell;
  rows: { id: string; title: string; sub: string; action?: string }[];
}) {
  if (!count) return null;
  const tones = {
    amber: "border-amber-300 bg-amber-50 text-amber-600",
    red: "border-red-200 bg-red-50 text-red-600",
    blue: "border-blue-200 bg-blue-50 text-blue-600",
  };
  return (
    <div className={`mt-4 rounded-xl border p-3 ${tones[tone]}`}>
      <div className="flex items-center gap-2 font-extrabold">
        <Icon className="h-5 w-5" /> {title}
        <span className="rounded-full bg-current/10 px-2 text-sm">{num(count)}</span>
      </div>
      <div className="mt-2 divide-y divide-slate-200/70">
        {rows.map((r) => (
          <Link key={r.id} to="/mothers" className="flex items-center gap-3 py-3 text-[#10204a]">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{r.title}</span>
              <span className="text-sm text-slate-500">{r.sub}</span>
            </span>
            {r.action && (
              <span className="rounded-lg border border-blue-300 bg-white px-3 py-1 text-sm font-bold text-blue-600">
                {r.action}
              </span>
            )}
            <ChevronLeft className="h-4 w-4 text-slate-400" />
          </Link>
        ))}
      </div>
    </div>
  );
}
