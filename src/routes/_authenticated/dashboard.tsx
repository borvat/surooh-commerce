import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { aggregateByMother, isLate, marginState } from "@/lib/warehouse-study";
import { HomeApproved, type HomeData } from "@/components/app/home-approved";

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
  `${(cents / 100).toLocaleString("nl-NL", { maximumFractionDigits: 0 })} €`;
const num = (v: number) => v.toLocaleString("en-US");
const BARS = ["#f97316", "#2563eb", "#0d9488", "#22c55e", "#7c3aed"];

function HomePage() {
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["home-approved"], queryFn: loadHome });
  const orders = q.data?.orders ?? [];
  const lines = q.data?.lines ?? [];
  const mothers = q.data?.mothers ?? [];
  // Real data only: empty staging = zeros and empty lists, never demo data.

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const yStart = new Date(start);
  yStart.setDate(yStart.getDate() - 1);
  const today = orders.filter((o) => new Date(o.created_at) >= start);
  const yesterday = orders.filter(
    (o) => new Date(o.created_at) >= yStart && new Date(o.created_at) < start,
  );
  const pct = (a: number, b: number) =>
    b > 0 ? `${Math.abs(Math.round(((a - b) / b) * 100))}%` : "0%";
  const sales = today.reduce((s, o) => s + (o.amount_cents ?? 0), 0);
  const salesY = yesterday.reduce((s, o) => s + (o.amount_cents ?? 0), 0);
  const profitRows = today.filter((o) => o.profit_cents != null);
  const profit = profitRows.reduce((s, o) => s + o.profit_cents, 0);
  const profitY = yesterday
    .filter((o) => o.profit_cents != null)
    .reduce((s, o) => s + o.profit_cents, 0);
  const late = orders.filter((o) => isLate(o.ship_by, o.stage));
  const oldestLateH = late.length
    ? Math.max(
        ...late.map((o) => Math.round((Date.now() - new Date(o.created_at).getTime()) / 3_600_000)),
      )
    : 0;
  const bestAgg = aggregateByMother(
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
  const maxQ = bestAgg[0]?.quantity || 1;
  const data: HomeData = {
    userName: me?.email?.split("@")[0] ?? "—",
    dateLabel: `اليوم: ${new Intl.DateTimeFormat("ar", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date())}`,
    orders: num(today.length),
    ordersDelta: pct(today.length, yesterday.length),
    inProgress: `${num(today.filter((o) => !["delivered", "cancelled", "returned"].includes(o.stage)).length)} قيد التنفيذ الآن`,
    sales: eur(sales),
    salesDelta: pct(sales, salesY),
    profit: profitRows.length ? eur(profit) : "غير مثبت",
    profitDelta: pct(profit, profitY),
    profitMargin:
      sales > 0 && profitRows.length
        ? `هامش الربح ${Math.round((profit / sales) * 100)}%`
        : "يحتاج سعر شراء ومصاريف",
    late: num(late.length),
    lateFoot: late.length ? `أقدم طلب منذ ${num(oldestLateH)} ساعة` : "لا تأخير اليوم",
    best: bestAgg.length
      ? bestAgg.map((b, i) => {
          const m = motherById.get(b.motherId);
          const l = lineByMother.get(b.motherId);
          return {
            name: m?.name ?? l?.product_name ?? String(b.motherId),
            sub: [m?.platform_code ?? l?.platform_code, m?.sku].filter(Boolean).join(" | "),
            qty: num(b.quantity),
            amount: eur(b.amountCents),
            img: m?.image_url ?? l?.image_url ?? null,
            bar: BARS[i]!,
            width: Math.max(10, (b.quantity / maxQ) * 100),
          };
        })
      : [],
    bestTotal: `إجمالي مبيعات أفضل ${num(bestAgg.length)} منتجات: ${eur(bestAgg.reduce((s, b) => s + b.amountCents, 0))}`,
    bestDelta: "",
    alertTotal: num(review.length + zero.length + reorder.length),
    reviewCount: num(review.length),
    zeroCount: num(zero.length),
    reorderCount: num(reorder.length),
    review: review.slice(0, 3).map((m) => ({
      title: m.name,
      sub: "لازم مراجعة — سعر شراء أو مصاريف ناقصة",
      badge: "!",
      tone: "#d97706",
    })),
    zero: zero.slice(0, 2).map((m) => ({
      title: m.name,
      sub: "نفد المخزون",
      img: m.image_url ?? null,
    })),
    reorder: reorder.slice(0, 2).map((m) => ({
      title: m.name,
      sub: `متبقي ${num(Math.max(0, (m.on_hand ?? 0) - (m.reserved ?? 0)))} قطع`,
      img: m.image_url ?? null,
    })),
  };
  return <HomeApproved data={data} />;
}
