import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { aggregateByMother, isLate, marginState } from "@/lib/warehouse-study";
import { bolHomeStats, type BolOrderRecord } from "@/lib/home-bol-orders";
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

/**
 * Read ALL rows of a table for the org, paginating past PostgREST's
 * 1000-row cap. A plain .limit(5000) silently returned only 1000 of
 * 2,279 mothers/children, so home counters and alerts were wrong.
 */
async function fetchAll(build: () => Row): Promise<Row[]> {
  const out: Row[] = [];
  // 500-row pages: 1000-row select("*") pages under a sync writing at
  // the same time hit statement timeout and home fell back to zeros.
  for (let from = 0; ; from += 500) {
    const { data, error } = await build().range(from, from + 499);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 500) break;
  }
  return out;
}

// Last good rows per source: a failed/partial refetch (sync writing,
// statement timeout) must never zero home — keep showing the last
// real numbers until a fresh read succeeds. Sam 2026-12-20: home
// showed 0 open / 0 today while 122 real orders sat in the records.
const lastGood = new Map<string, Row[]>();
const safe = (key: string, p: Promise<Row[]>) =>
  p
    .then((rows) => {
      if (rows.length) lastGood.set(key, rows);
      return rows.length ? rows : (lastGood.get(key) ?? rows);
    })
    .catch(() => lastGood.get(key) ?? ([] as Row[]));

async function loadHome() {
  // Home reads every real source, each isolated: one failing table or
  // column must never zero the whole page (that hid 15 real bol orders
  // worth 296.85 EUR behind a fake 0). No organization_id filter:
  // RLS already scopes rows to the user's organizations, so the
  // general admin sees IBBO and QNAN together in one program while a
  // dedicated supervisor sees only his company. Filtering by
  // current_org_id() hid records stored under the channel's org.
  const [orders, lines, mothers, bolOrders, children, channels, traders, invoices, bolKinds] =
    await Promise.all([
      safe(
        "orders",
        fetchAll(() =>
          db.from("order_workflow").select("*").order("created_at", { ascending: false }),
        ),
      ),
      safe(
        "lines",
        fetchAll(() => db.from("order_workflow_lines").select("*")),
      ),
      safe(
        "mothers",
        fetchAll(() => db.from("mother_products").select("*")),
      ),
      safe(
        "bolOrders",
        fetchAll(() =>
          db
            .from("bol_readonly_records")
            .select("external_id,status,amount_cents,occurred_at,raw")
            .eq("kind", "order")
            .order("occurred_at", { ascending: false, nullsFirst: false })
            .order("external_id", { ascending: true }),
        ),
      ) as Promise<BolOrderRecord[]>,
      safe(
        "children",
        fetchAll(() => db.from("mother_child_offers").select("*")),
      ),
      safe(
        "channels",
        fetchAll(() => db.from("sales_channels").select("*")),
      ),
      safe(
        "traders",
        fetchAll(() => db.from("suppliers").select("id,name")),
      ),
      safe(
        "invoices",
        fetchAll(() => db.from("vat_invoices").select("id,total_cents,created_at")),
      ),
      safe(
        "bolKinds",
        fetchAll(() => db.from("bol_readonly_records").select("kind,status")),
      ),
    ]);
  return { orders, lines, mothers, bolOrders, children, channels, traders, invoices, bolKinds };
}

const eur = (cents: number) =>
  `${(cents / 100).toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const num = (v: number) => v.toLocaleString("en-US");
const BARS = ["#f97316", "#2563eb", "#0d9488", "#22c55e", "#7c3aed"];

function HomePage() {
  const { data: me } = useMe();
  const q = useQuery({
    queryKey: ["home-approved"],
    queryFn: loadHome,
    refetchInterval: 60_000,
    placeholderData: (prev) => prev,
  });
  const orders = q.data?.orders ?? [];
  const lines = q.data?.lines ?? [];
  const mothers = q.data?.mothers ?? [];
  const bol = bolHomeStats(q.data?.bolOrders ?? []);
  const children = q.data?.children ?? [];
  const channels = q.data?.channels ?? [];
  const traders = q.data?.traders ?? [];
  const invoices = q.data?.invoices ?? [];
  const bolKinds = q.data?.bolKinds ?? [];

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const yStart = new Date(start);
  yStart.setDate(yStart.getDate() - 1);
  const today = orders.filter((o) => new Date(o.created_at) >= start);
  const yesterday = orders.filter(
    (o) => new Date(o.created_at) >= yStart && new Date(o.created_at) < start,
  );
  const pct = (a: number, b: number) =>
    b > 0 ? `${Math.abs(Math.round(((a - b) / b) * 100))}%` : a > 0 ? "100%" : "0%";
  const hasBol = bol.total > 0;
  const todayCount = hasBol ? bol.todayCount : today.length;
  const sales = hasBol ? bol.todaySalesCents : today.reduce((s, o) => s + (o.amount_cents ?? 0), 0);
  const salesY = hasBol
    ? bol.yesterdaySalesCents
    : yesterday.reduce((s, o) => s + (o.amount_cents ?? 0), 0);

  const childByEan = new Map<string, Row>();
  for (const c of children) if (c.ean && !childByEan.has(c.ean)) childByEan.set(c.ean, c);
  const motherById = new Map(mothers.map((m) => [m.id, m]));

  // Profit today from real costs: today's bol items × mother purchase/
  // shipping/commission. Any item without a mother or purchase price
  // makes profit غير مثبت (never a fake number), with the missing count.
  let profit: number | null = null;
  let profitMissing = 0;
  if (hasBol && bol.todayItems.length) {
    let sum = 0;
    for (const item of bol.todayItems) {
      const m = motherById.get(childByEan.get(item.ean)?.mother_id);
      if (!m || m.purchase_price_cents == null) {
        profitMissing += item.quantity;
        continue;
      }
      const cost =
        (m.purchase_price_cents + (m.shipping_cents ?? 0) + (m.commission_cents ?? 0)) *
        item.quantity;
      sum += item.amountCents - cost;
    }
    if (profitMissing === 0) profit = sum;
  } else {
    const rows = today.filter((o) => o.profit_cents != null);
    if (rows.length) profit = rows.reduce((s, o) => s + o.profit_cents, 0);
  }

  const lateWf = orders.filter((o) => isLate(o.ship_by, o.stage));
  const lateCount = hasBol ? bol.lateCount : lateWf.length;
  const oldestLateH = hasBol
    ? bol.oldestLateHours
    : lateWf.length
      ? Math.max(
          ...lateWf.map((o) =>
            Math.round((Date.now() - new Date(o.created_at).getTime()) / 3_600_000),
          ),
        )
      : 0;

  // Aggregate by MOTHER before ranking: one mother sells through
  // many EANs/children, and ranking per EAN split her quantity and
  // could show the same mother twice in the top 5 (scrambled list).
  const bestByMother = new Map<
    string,
    { motherId: string; quantity: number; amountCents: number; ean: string; title: string | null }
  >();
  for (const b of bol.todayItems) {
    const motherId = childByEan.get(b.ean)?.mother_id ?? b.ean;
    const cur = bestByMother.get(motherId) ?? {
      motherId,
      quantity: 0,
      amountCents: 0,
      ean: b.ean,
      title: b.title,
    };
    cur.quantity += b.quantity;
    cur.amountCents += b.amountCents;
    if (!cur.title && b.title) cur.title = b.title;
    bestByMother.set(motherId, cur);
  }
  const bestAgg = hasBol
    ? [...bestByMother.values()]
        .sort(
          (a, b) =>
            b.quantity - a.quantity ||
            b.amountCents - a.amountCents ||
            String(a.motherId).localeCompare(String(b.motherId)),
        )
        .slice(0, 5)
    : aggregateByMother(
        lines
          .filter((l) => new Date(l.created_at) >= start)
          .map((l) => ({
            motherId: l.mother_id ?? l.product_name,
            quantity: l.final_pieces ?? l.order_qty * l.pieces_per_offer,
            amountCents: l.amount_cents,
          })),
      )
        .slice(0, 5)
        .map((b) => ({ ...b, ean: null as string | null, title: null as string | null }));
  const lineByMother = new Map<string, Row>();
  for (const l of lines)
    if (!lineByMother.has(l.mother_id ?? l.product_name))
      lineByMother.set(l.mother_id ?? l.product_name, l);

  // Alerts from every real source: mothers needing review (margin),
  // channel sync errors, zero stock (mother or all children paused/
  // zero), reorder point.
  const reviewMothers = mothers.filter(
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
  const channelErrors = channels.filter((c) => c.sync_error || c.sync_status === "error");
  const zero = mothers.filter(
    (m) => m.kind !== "composite" && (m.on_hand ?? 0) - (m.reserved ?? 0) <= 0,
  );
  const reorder = mothers.filter(
    (m) =>
      m.kind !== "composite" &&
      (m.on_hand ?? 0) > 0 &&
      (m.on_hand ?? 0) - (m.reserved ?? 0) <= (m.reorder_point ?? 0),
  );
  const reviewCount = reviewMothers.length + channelErrors.length;
  const alertTotal = reviewCount + zero.length + reorder.length;

  const connected = channels.filter((c) => c.status === "connected").length;
  const kindCount = (k: string) => bolKinds.filter((r) => r.kind === k).length;
  const bestTotalCents = bestAgg.reduce((s, b) => s + b.amountCents, 0);
  const maxQ = bestAgg[0]?.quantity || 1;

  const data: HomeData = {
    userName: me?.email?.split("@")[0] ?? "—",
    dateLabel: `اليوم: ${new Intl.DateTimeFormat("ar", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date())}`,
    orders: num(todayCount),
    ordersDelta: pct(todayCount, hasBol ? bol.yesterdayCount : yesterday.length),
    inProgress: hasBol
      ? `${num(bol.open)} مفتوح بدو معالجة · ${num(bol.total)} طلب bol`
      : `${num(today.filter((o) => !["delivered", "cancelled", "returned"].includes(o.stage)).length)} قيد التنفيذ الآن`,
    openOrders: num(hasBol ? bol.open : 0),
    openFoot: hasBol ? `${num(bol.total)} طلب bol بالمجموع` : "لا طلبات bol مسحوبة بعد",
    sales: eur(sales),
    salesDelta: pct(sales, salesY),
    salesFoot: todayCount
      ? `${num(todayCount)} طلب · متوسط ${eur(Math.round(sales / todayCount))}`
      : "لا طلبات اليوم",
    salesPositive: sales > 0,
    hasAlerts: alertTotal > 0,
    shortcutSubs: [
      `${num(mothers.length)} أمية · ${num(children.length)} ولد`,
      `${num(bol.open)} مفتوح بدو معالجة · ${num(kindCount("return"))} مرتجع`,
      `${num(connected)} مربوطة من ${num(channels.length)}`,
      `${num(traders.length)} تاجر`,
      `${num(invoices.length)} فاتورة · مبيعات ${eur(sales)}`,
      `${num(zero.length)} صفر · ${num(reorder.length)} إعادة طلب`,
      channelErrors.length ? `${num(channelErrors.length)} خطأ مزامنة` : "كل القنوات سليمة",
    ],
    profit: profit != null ? eur(profit) : "غير مثبت",
    profitDelta: "0%",
    profitMargin:
      profit != null && sales > 0
        ? `هامش الربح ${Math.round((profit / sales) * 100)}%`
        : profitMissing
          ? `${num(profitMissing)} قطعة بلا سعر شراء`
          : "يحتاج سعر شراء ومصاريف",
    late: num(lateCount),
    lateFoot: lateCount ? `أقدم طلب منذ ${num(oldestLateH)} ساعة` : "لا تأخير اليوم",
    best: bestAgg.map((b, i) => {
      const m = motherById.get(b.motherId);
      const l = lineByMother.get(b.motherId);
      const c = b.ean ? childByEan.get(b.ean) : undefined;
      return {
        name: b.title ?? m?.name ?? c?.bol_name ?? l?.product_name ?? String(b.motherId),
        sub: [m?.platform_code ?? l?.platform_code, m?.sku ?? b.ean].filter(Boolean).join(" | "),
        qty: num(b.quantity),
        amount: eur(b.amountCents),
        img: m?.image_url ?? c?.bol_image_url ?? l?.image_url ?? null,
        q: m?.platform_code ?? m?.sku ?? b.ean ?? undefined,
        bar: BARS[i]!,
        width: Math.max(10, (b.quantity / maxQ) * 100),
      };
    }),
    bestTotal: `إجمالي مبيعات أفضل ${num(bestAgg.length)} منتجات: ${eur(bestTotalCents)}`,
    bestDelta: hasBol ? pct(bestTotalCents, bol.bestYesterdayTotalCents) : "",
    alertTotal: num(alertTotal),
    reviewCount: num(reviewCount),
    zeroCount: num(zero.length),
    reorderCount: num(reorder.length),
    review: [
      ...channelErrors.map((c) => ({
        title: c.name ?? c.code ?? "قناة",
        sub: `خطأ مزامنة: ${String(c.sync_error ?? "").slice(0, 60)}`,
        badge: "!",
        tone: "#dc2626",
        href: "/channels",
      })),
      ...reviewMothers.map((m) => ({
        title: m.name,
        sub: "لازم مراجعة — سعر شراء أو مصاريف ناقصة",
        badge: "!",
        tone: "#d97706",
        href: `/mothers?filter=review&search=${encodeURIComponent(m.platform_code ?? m.sku ?? m.name)}`,
      })),
    ].slice(0, 3),
    zero: zero.slice(0, 2).map((m) => ({
      title: m.name,
      sub: "نفد المخزون",
      img: m.image_url ?? "",
      href: `/mothers?filter=zero&search=${encodeURIComponent(m.platform_code ?? m.sku ?? m.name)}`,
      orderHref: `/traders?search=${encodeURIComponent(m.name)}`,
    })),
    reorder: reorder.slice(0, 2).map((m) => ({
      title: m.name,
      sub: `متبقي ${num(Math.max(0, (m.on_hand ?? 0) - (m.reserved ?? 0)))} قطع`,
      img: m.image_url ?? "",
      href: `/mothers?search=${encodeURIComponent(m.platform_code ?? m.sku ?? m.name)}`,
      orderHref: `/traders?search=${encodeURIComponent(m.name)}`,
    })),
    // Live search index from official mothers + their bol children:
    // name, SKU, platform code and every child EAN are searchable.
    searchIndex: mothers.map((m) => {
      const kids = children.filter((c) => c.mother_id === m.id);
      return {
        name: m.name,
        sub: [m.platform_code, m.sku, kids[0]?.ean].filter(Boolean).join(" | "),
        img: m.image_url ?? kids.find((c) => c.bol_image_url)?.bol_image_url ?? null,
        q: m.platform_code ?? m.sku ?? kids[0]?.ean ?? m.name,
      };
    }),
  };
  return <HomeApproved data={data} onRefresh={() => void q.refetch()} />;
}
