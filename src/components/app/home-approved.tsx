import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  Clock3,
  Flame,
  Headphones,
  Layers,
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
  Banknote,
} from "lucide-react";

export type HomeData = {
  userName: string;
  dateLabel: string;
  orders: string;
  ordersDelta: string;
  inProgress: string;
  sales: string;
  salesDelta: string;
  salesFoot: string;
  salesPositive: boolean;
  hasAlerts: boolean;
  shortcutSubs: string[];
  profit: string;
  profitDelta: string;
  profitMargin: string;
  late: string;
  lateFoot: string;
  best: {
    name: string;
    sub: string;
    qty: string;
    amount: string;
    img: string | null;
    bar: string;
    width: number;
  }[];
  bestTotal: string;
  bestDelta: string;
  alertTotal: string;
  review: { title: string; sub: string; badge: string; tone: string }[];
  zero: { title: string; sub: string; img: string }[];
  reorder: { title: string; sub: string; img: string }[];
  reviewCount: string;
  zeroCount: string;
  reorderCount: string;
};

const NAV = [
  { to: "/dashboard", label: "لوحة التحكم", Icon: ShoppingCart, active: true },
  { to: "/mothers", label: "المنتجات", Icon: Layers, active: false },
  { to: "/warehouse", label: "المنتجات", Icon: Package, active: false },
  { to: "/order-flow", label: "الطلبات", Icon: ShoppingCart, active: false },
  { to: "/channels", label: "القنوات", Icon: Share2, active: false },
  { to: "/traders", label: "العملاء", Icon: Users, active: false },
  { to: "/finance", label: "التقارير", Icon: BarChart3, active: false },
  { to: "/settings", label: "الإعدادات", Icon: Settings, active: false },
] as const;

const SHORTCUTS = [
  {
    to: "/mothers",
    label: "المنتجات",
    sub: "إدارة الكتالوج والمخزون",
    Icon: Boxes,
    bg: "#e8f1ff",
    fg: "#2563eb",
  },
  {
    to: "/order-flow",
    label: "الطلبات",
    sub: "متابعة ومعالجة الطلبيات",
    Icon: ShoppingCart,
    bg: "#e0f2fe",
    fg: "#0284c7",
  },
  {
    to: "/channels",
    label: "القنوات",
    sub: "ربط المتاجر",
    Icon: Share2,
    bg: "#f3e8ff",
    fg: "#9333ea",
  },
  {
    to: "/traders",
    label: "العملاء",
    sub: "بيانات العملاء",
    Icon: Users,
    bg: "#dcfce7",
    fg: "#16a34a",
  },
  {
    to: "/finance",
    label: "التقارير",
    sub: "تحليلات الأداء",
    Icon: BarChart3,
    bg: "#ffedd5",
    fg: "#f97316",
  },
  {
    to: "/warehouse",
    label: "المخزون",
    sub: "الأرصدة والتنبيهات",
    Icon: Layers,
    bg: "#ccfbf1",
    fg: "#0d9488",
  },
  {
    to: "/settings",
    label: "الإعدادات",
    sub: "ضبط النظام",
    Icon: Settings,
    bg: "#f1f5f9",
    fg: "#64748b",
  },
] as const;

const pad = <T,>(rows: T[], n: number, empty: T): T[] =>
  rows.length >= n ? rows : [...rows, ...Array.from({ length: n - rows.length }, () => empty)];

export function HomeApproved({ data: raw }: { data: HomeData }) {
  const data: HomeData = {
    ...raw,
    review: pad(raw.review, 3, {
      title: "—",
      sub: "لا عناصر تحتاج مراجعة",
      badge: "✓",
      tone: "#16a34a",
    }),
    zero: pad(raw.zero, 2, { title: "—", sub: "لا صفر مخزون", img: "" }),
    reorder: pad(raw.reorder, 2, { title: "—", sub: "لا إعادة طلب قريب", img: "" }),
  };
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // Fit the exact 1408x1760 approved board into the actual container
    // width (never window width): the whole image, nothing cropped.
    const fit = () => setScale(Math.min(1, el.clientWidth / 1408));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={wrap}
      style={{
        position: "relative",
        width: "100%",
        height: 1760 * scale,
        background: "#eef3fb",
        overflow: "hidden",
      }}
    >
      <div
        dir="rtl"
        style={{
          position: "absolute",
          top: 0,
          right: Math.max(0, ((wrap.current?.clientWidth ?? 1408) - 1408 * scale) / 2),
          width: 1408,
          height: 1760,
          transform: `scale(${scale})`,
          transformOrigin: "top right",
          display: "flex",
          fontFamily: "'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif",
          color: "#0a1e4e",
          background: "#f3f6fc",
        }}
      >
        {/* Sidebar — right in RTL */}
        <aside
          style={{
            width: 190,
            flex: "0 0 190px",
            background: "linear-gradient(180deg,#001a6e 0%,#00145c 55%,#000f45 100%)",
            color: "#fff",
            display: "flex",
            flexDirection: "column",
            padding: "16px 14px 18px",
            boxSizing: "border-box",
          }}
        >
          <div style={{ textAlign: "center" }}>
            <span
              style={{
                width: 78,
                height: 72,
                borderRadius: 10,
                display: "grid",
                placeItems: "center",
                margin: "0 auto",
                background: "rgba(37,99,235,.25)",
                color: "#bfdbfe",
              }}
            >
              <Boxes size={44} />
            </span>
            <div style={{ fontSize: 39, fontWeight: 800, lineHeight: 1.05, marginTop: 2 }}>
              منصتي
            </div>
            <div style={{ fontSize: 13, color: "#c7d7ff", marginTop: 3 }}>لوحة إدارة المنتجات</div>
          </div>
          <nav style={{ marginTop: 34, display: "grid", gap: 15 }}>
            {NAV.map(({ to, label, Icon, active }) => (
              <Link
                key={label + to}
                to={to}
                style={{
                  height: 56,
                  borderRadius: 12,
                  padding: "0 16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: 18,
                  whiteSpace: "nowrap",
                  fontWeight: active ? 800 : 600,
                  color: "#fff",
                  textDecoration: "none",
                  background: active ? "linear-gradient(90deg,#0b6bff,#0057e6)" : "transparent",
                  boxShadow: active ? "0 8px 18px rgba(0,90,255,.35)" : "none",
                }}
              >
                <span>{label}</span>
                <Icon size={23} strokeWidth={2.1} />
              </Link>
            ))}
          </nav>
          <div
            style={{
              marginTop: "auto",
              border: "1px solid rgba(147,184,255,.45)",
              background: "rgba(37,99,235,.16)",
              borderRadius: 16,
              padding: "20px 14px 16px",
              textAlign: "center",
            }}
          >
            <Headphones size={38} style={{ margin: "0 auto", color: "#bfdbfe" }} />
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 10, whiteSpace: "nowrap" }}>
              تحتاج مساعدة؟
            </div>
            <div style={{ fontSize: 12, color: "#c7d7ff", marginTop: 5, whiteSpace: "nowrap" }}>
              تواصل مع الدعم الفني
            </div>
            <Link
              to="/chat"
              style={{
                display: "block",
                marginTop: 14,
                border: "1px solid #60a5fa",
                borderRadius: 10,
                padding: "8px 0",
                color: "#fff",
                fontWeight: 800,
                fontSize: 16,
                textDecoration: "none",
              }}
            >
              الدعم
            </Link>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 18 }}>
            <span
              style={{
                width: 46,
                height: 46,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                background: "#2563eb",
                color: "#fff",
                fontWeight: 900,
                flex: "0 0 46px",
              }}
            >
              {data.userName.slice(0, 1).toUpperCase()}
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, whiteSpace: "nowrap" }}>
                {data.userName}
              </div>
              <div style={{ fontSize: 12, color: "#c7d7ff" }}>مدير النظام ⌄</div>
            </div>
          </div>
        </aside>

        {/* Main */}
        <main style={{ width: 1218, flex: "0 0 1218px", boxSizing: "border-box" }}>
          <header
            style={{
              position: "relative",
              height: 148,
              background: "#fff",
              borderBottom: "1px solid #dbe4f2",
              boxSizing: "border-box",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 16,
                right: 28,
                fontSize: 17,
                fontWeight: 700,
                color: "#334155",
              }}
            >
              الرئيسية <span style={{ color: "#94a3b8" }}>‹</span>
            </div>
            <div
              style={{
                position: "absolute",
                top: 12,
                left: 28,
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <ChevronDown size={18} color="#2563eb" />
              <span
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  background: "#2563eb",
                  color: "#fff",
                  fontWeight: 900,
                }}
              >
                {data.userName.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <div style={{ fontSize: 17, fontWeight: 800 }}>{data.userName}</div>
                <div style={{ fontSize: 13, color: "#64748b" }}>مدير النظام</div>
              </div>
              <div style={{ width: 1, height: 44, background: "#e2e8f0", marginRight: 18 }} />
            </div>
            <h1
              style={{
                position: "absolute",
                top: 48,
                right: 28,
                margin: 0,
                fontSize: 43,
                fontWeight: 900,
              }}
            >
              لوحة اليوم
            </h1>
            <p
              style={{
                position: "absolute",
                top: 108,
                right: 28,
                margin: 0,
                fontSize: 16,
                color: "#475569",
                display: "flex",
                gap: 8,
                alignItems: "center",
              }}
            >
              <Boxes size={19} color="#2563eb" /> نظرة سريعة على أداء متجرك اليوم من جميع القنوات في
              مكان واحد
            </p>
            <label
              style={{
                position: "absolute",
                top: 82,
                left: 150,
                width: 545,
                height: 50,
                border: "1px solid #cbd5e1",
                borderRadius: 13,
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "0 16px",
                boxSizing: "border-box",
                background: "#fff",
              }}
            >
              <Search size={23} color="#2563eb" />
              <input
                placeholder="ابحث عن منتج، أمية، ‏EAN، SKU‏..."
                style={{
                  flex: 1,
                  border: 0,
                  outline: 0,
                  fontSize: 16,
                  fontFamily: "inherit",
                  background: "transparent",
                }}
              />
              <kbd
                style={{
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  borderRadius: 6,
                  padding: "2px 7px",
                  fontSize: 13,
                  color: "#64748b",
                }}
              >
                ⌘K
              </kbd>
            </label>
            <div
              style={{
                position: "absolute",
                top: 92,
                left: 28,
                display: "flex",
                gap: 26,
                alignItems: "center",
              }}
            >
              <span style={{ position: "relative" }}>
                <Bell size={27} color="#2563eb" />
                {data.hasAlerts && (
                  <i
                    style={{
                      position: "absolute",
                      top: -2,
                      left: -1,
                      width: 9,
                      height: 9,
                      borderRadius: "50%",
                      background: "#ef4444",
                    }}
                  />
                )}
              </span>
              <CircleHelp size={27} color="#2563eb" />
            </div>
          </header>

          <div style={{ padding: "22px 26px 0", boxSizing: "border-box" }}>
            <div style={{ display: "flex", gap: 14, height: 54 }}>
              <Link
                to="/order-flow"
                style={{
                  width: 205,
                  borderRadius: 13,
                  background: "linear-gradient(90deg,#0b6bff,#0057e6)",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                  fontSize: 20,
                  fontWeight: 800,
                  textDecoration: "none",
                  boxShadow: "0 8px 18px rgba(0,90,255,.25)",
                }}
              >
                إضافة طلب <Plus size={24} />
              </Link>
              <div
                style={{
                  width: 315,
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                  borderRadius: 13,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 12,
                  fontSize: 18,
                  fontWeight: 700,
                }}
              >
                {data.dateLabel} <ChevronDown size={19} />
              </div>
            </div>

            {/* KPI */}
            <section
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4,1fr)",
                gap: 18,
                marginTop: 22,
                height: 330,
              }}
            >
              <Kpi
                label="طلبات اليوم"
                value={data.orders}
                delta={data.ordersDelta}
                foot={
                  <>
                    <i style={dot} /> {data.inProgress}
                  </>
                }
                Icon={ShoppingCart}
                bg="#e8f1ff"
                fg="#2563eb"
              />
              <Kpi
                label="مبيعات اليوم"
                value={data.sales}
                delta={data.salesDelta}
                foot={data.salesFoot}
                Icon={Banknote}
                bg="#dcfce7"
                fg="#16a34a"
                spark={data.salesPositive}
              />
              <Kpi
                label="الربح اليوم"
                value={data.profit}
                delta={data.profitDelta}
                foot={data.profitMargin}
                Icon={TrendingUp}
                bg="#f3e8ff"
                fg="#9333ea"
              />
              <article
                style={{
                  ...card,
                  background: "#fff7f7",
                  borderColor: "#fecaca",
                  position: "relative",
                  padding: 24,
                  boxSizing: "border-box",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                  }}
                >
                  <div style={{ fontSize: 22, fontWeight: 800 }}>طلبات متأخرة</div>
                  <span style={{ ...iconBox, background: "#fee2e2", color: "#dc2626" }}>
                    <Clock3 size={30} />
                  </span>
                </div>
                <div style={{ fontSize: 46, fontWeight: 900, color: "#dc2626", marginTop: 28 }}>
                  {data.late}
                </div>
                <span
                  style={{
                    display: "inline-block",
                    background: "#ef4444",
                    color: "#fff",
                    borderRadius: 9,
                    padding: "5px 16px",
                    fontWeight: 800,
                    fontSize: 16,
                    marginTop: 10,
                  }}
                >
                  تحتاج متابعة
                </span>
                <div style={{ fontSize: 16, color: "#475569", marginTop: 16 }}>{data.lateFoot}</div>
                <Link
                  to="/order-flow"
                  style={{
                    position: "absolute",
                    right: 24,
                    bottom: 22,
                    color: "#dc2626",
                    fontWeight: 800,
                    fontSize: 17,
                    textDecoration: "none",
                  }}
                >
                  عرض الكل ‹
                </Link>
              </article>
            </section>

            {/* Middle */}
            <section
              style={{
                display: "grid",
                gridTemplateColumns: "735px 413px",
                gap: 18,
                marginTop: 20,
                height: 820,
              }}
            >
              <article
                style={{
                  ...card,
                  padding: "22px 24px 0",
                  boxSizing: "border-box",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                  }}
                >
                  <div>
                    <h2
                      style={{
                        margin: 0,
                        fontSize: 27,
                        fontWeight: 900,
                        display: "flex",
                        gap: 10,
                        alignItems: "center",
                      }}
                    >
                      <Flame size={30} color="#f97316" fill="#ffedd5" /> الأكثر مبيعاً اليوم
                    </h2>
                    <div style={{ color: "#64748b", fontSize: 16, marginTop: 5, marginRight: 40 }}>
                      حسب الكمية المباعة
                    </div>
                  </div>
                  <Link
                    to="/order-flow"
                    style={{
                      color: "#2563eb",
                      fontWeight: 800,
                      fontSize: 17,
                      textDecoration: "none",
                      marginTop: 6,
                    }}
                  >
                    عرض الكل ‹
                  </Link>
                </div>
                <div style={{ marginTop: 14 }}>
                  {data.best.length === 0 &&
                    [1, 2, 3, 4, 5].map((rank) => (
                      <div
                        key={rank}
                        style={{
                          height: 126,
                          borderTop: "1px solid #e8eef7",
                          display: "flex",
                          alignItems: "center",
                          gap: 16,
                          boxSizing: "border-box",
                          color: "#94a3b8",
                        }}
                      >
                        <span
                          style={{
                            width: 42,
                            height: 42,
                            borderRadius: "50%",
                            display: "grid",
                            placeItems: "center",
                            color: "#fff",
                            fontWeight: 900,
                            fontSize: 20,
                            background: rank === 1 ? "#f97316" : "#8a7f72",
                            flex: "0 0 42px",
                          }}
                        >
                          {rank}
                        </span>
                        <span
                          style={{
                            width: 104,
                            height: 90,
                            borderRadius: 14,
                            border: "1px solid #e2e8f0",
                            display: "grid",
                            placeItems: "center",
                            background: "#f8fafc",
                            flex: "0 0 104px",
                          }}
                        >
                          <Package size={34} />
                        </span>
                        <div style={{ width: 292, fontSize: 19, fontWeight: 700 }}>
                          {rank === 1 ? "لا مبيعات اليوم" : "—"}
                        </div>
                        <div style={{ textAlign: "center", width: 66 }}>
                          <div
                            style={{
                              background: "#f1f5f9",
                              border: "1px solid #e2e8f0",
                              borderRadius: 10,
                              padding: "6px 0",
                              fontSize: 20,
                              fontWeight: 800,
                            }}
                          >
                            0
                          </div>
                          <div style={{ fontSize: 13, marginTop: 4 }}>قطعة</div>
                        </div>
                        <div style={{ flex: 1, textAlign: "left", fontSize: 21, fontWeight: 800 }}>
                          0 €
                        </div>
                      </div>
                    ))}
                  {data.best.map((b, i) => (
                    <div
                      key={b.name + i}
                      style={{
                        height: 126,
                        borderTop: "1px solid #e8eef7",
                        display: "flex",
                        alignItems: "center",
                        gap: 16,
                        boxSizing: "border-box",
                      }}
                    >
                      <span
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: "50%",
                          display: "grid",
                          placeItems: "center",
                          color: "#fff",
                          fontWeight: 900,
                          fontSize: 20,
                          background: i === 0 ? "#f97316" : "#8a7f72",
                          flex: "0 0 42px",
                        }}
                      >
                        {i + 1}
                      </span>
                      {b.img ? (
                        <img
                          src={b.img}
                          alt=""
                          style={{
                            width: 104,
                            height: 90,
                            objectFit: "cover",
                            borderRadius: 14,
                            border: "1px solid #e2e8f0",
                          }}
                        />
                      ) : (
                        <span
                          style={{
                            width: 104,
                            height: 90,
                            borderRadius: 14,
                            border: "1px solid #e2e8f0",
                            display: "grid",
                            placeItems: "center",
                            color: "#94a3b8",
                            background: "#f8fafc",
                            flex: "0 0 104px",
                          }}
                        >
                          <Package size={34} />
                        </span>
                      )}
                      <div style={{ width: 292, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 21,
                            fontWeight: 800,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            display: "flex",
                            gap: 6,
                          }}
                        >
                          {b.name.split("‏").map((part, pi) => (
                            <span key={pi} dir={pi % 2 ? "ltr" : undefined}>
                              {part}
                            </span>
                          ))}
                        </div>
                        <div style={{ fontSize: 15, color: "#64748b", marginTop: 5 }}>{b.sub}</div>
                        <div
                          style={{
                            height: 7,
                            background: "#eef2f7",
                            borderRadius: 99,
                            marginTop: 14,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${b.width}%`,
                              height: "100%",
                              background: b.bar,
                              borderRadius: 99,
                            }}
                          />
                        </div>
                      </div>
                      <div style={{ textAlign: "center", width: 66 }}>
                        <div
                          style={{
                            background: "#f1f5f9",
                            border: "1px solid #e2e8f0",
                            borderRadius: 10,
                            padding: "6px 0",
                            fontSize: 20,
                            fontWeight: 800,
                          }}
                        >
                          {b.qty}
                        </div>
                        <div style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>قطعة</div>
                      </div>
                      <div
                        style={{
                          flex: 1,
                          textAlign: "left",
                          fontSize: 21,
                          fontWeight: 800,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {b.amount}
                      </div>
                    </div>
                  ))}
                </div>
                <div
                  style={{
                    height: 58,
                    margin: "0 -24px",
                    background: "#ecfdf3",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0 24px",
                    fontSize: 17,
                    fontWeight: 700,
                  }}
                >
                  <span>{data.bestTotal}</span>
                  <span style={{ color: "#16a34a" }}>{data.bestDelta}</span>
                </div>
              </article>

              <article
                style={{
                  ...card,
                  padding: "22px 20px 16px",
                  boxSizing: "border-box",
                  position: "relative",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 18,
                    left: 14,
                    minWidth: 28,
                    height: 28,
                    padding: "0 9px",
                    borderRadius: 99,
                    whiteSpace: "nowrap",
                    direction: "ltr",
                    background: "#ef4444",
                    color: "#fff",
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 900,
                    fontSize: 13,
                  }}
                >
                  {data.alertTotal}
                </span>
                <h2
                  style={{
                    margin: 0,
                    fontSize: 25,
                    fontWeight: 900,
                    display: "flex",
                    gap: 10,
                    alignItems: "center",
                  }}
                >
                  <Bell size={27} color="#ef4444" /> تنبيهات تحتاج مراجعة
                </h2>
                <AlertHead
                  title="تحتاج مراجعة"
                  count={data.reviewCount}
                  bg="#fff7e8"
                  fg="#d97706"
                  Icon={TriangleAlert}
                />
                {data.review.map((r, ri) => (
                  <div key={r.title + ri} style={alertRow}>
                    <i style={blueDot} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          letterSpacing: -0.2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {r.title}
                      </div>
                      <div style={{ fontSize: 13, color: "#64748b", marginTop: 3 }}>{r.sub}</div>
                    </div>
                    <span
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 10,
                        background: r.tone,
                        color: r.tone === "#fff" ? "#0a1e4e" : "#fff",
                        display: "grid",
                        placeItems: "center",
                        fontSize: 21,
                        fontWeight: 900,
                      }}
                    >
                      {r.badge}
                    </span>
                    <ChevronLeft size={18} color="#94a3b8" />
                  </div>
                ))}
                <AlertHead
                  title="صفر مخزون"
                  count={data.zeroCount}
                  bg="#fff1f2"
                  fg="#dc2626"
                  Icon={Package}
                />
                {data.zero.map((r, ri) => (
                  <div key={r.title + ri} style={alertRow}>
                    {r.title !== "—" ? (
                      <Link to="/traders" style={smallBtn}>
                        إعادة الطلب
                      </Link>
                    ) : (
                      <span style={{ width: 62 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          letterSpacing: -0.2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {r.title}
                      </div>
                      <div style={{ fontSize: 13, color: "#dc2626", marginTop: 3 }}>{r.sub}</div>
                    </div>
                    {r.img ? (
                      <img src={r.img} alt="" style={alertImg} />
                    ) : (
                      <span
                        style={{
                          ...alertImg,
                          display: "grid",
                          placeItems: "center",
                          color: "#94a3b8",
                          background: "#f8fafc",
                        }}
                      >
                        <Package size={20} />
                      </span>
                    )}
                    <ChevronLeft size={18} color="#94a3b8" />
                  </div>
                ))}
                <AlertHead
                  title="إعادة طلب قريب"
                  count={data.reorderCount}
                  bg="#eff6ff"
                  fg="#2563eb"
                  Icon={RefreshCcw}
                />
                {data.reorder.map((r, ri) => (
                  <div key={r.title + ri} style={alertRow}>
                    {r.title !== "—" ? (
                      <Link to="/traders" style={smallBtn}>
                        طلب الآن
                      </Link>
                    ) : (
                      <span style={{ width: 62 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          letterSpacing: -0.2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {r.title}
                      </div>
                      <div style={{ fontSize: 13, color: "#64748b", marginTop: 3 }}>{r.sub}</div>
                    </div>
                    {r.img ? (
                      <img src={r.img} alt="" style={alertImg} />
                    ) : (
                      <span
                        style={{
                          ...alertImg,
                          display: "grid",
                          placeItems: "center",
                          color: "#94a3b8",
                          background: "#f8fafc",
                        }}
                      >
                        <Package size={20} />
                      </span>
                    )}
                    <ChevronLeft size={18} color="#94a3b8" />
                  </div>
                ))}
                <Link
                  to="/mothers"
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    gap: 6,
                    color: "#2563eb",
                    fontWeight: 800,
                    fontSize: 17,
                    textDecoration: "none",
                    marginTop: 14,
                  }}
                >
                  عرض جميع التنبيهات <ChevronLeft size={18} />
                </Link>
              </article>
            </section>

            {/* Shortcuts */}
            <section style={{ marginTop: 22 }}>
              <div
                style={{
                  height: 42,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <h2
                  style={{
                    margin: 0,
                    fontSize: 26,
                    fontWeight: 900,
                    display: "flex",
                    gap: 10,
                    alignItems: "center",
                  }}
                >
                  <LayoutGrid size={27} color="#2563eb" /> اختصارات للأقسام
                </h2>
                <span
                  style={{
                    color: "#334155",
                    fontSize: 17,
                    fontWeight: 700,
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <Settings size={20} color="#2563eb" /> تخصيص الاختصارات
                </span>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7,1fr)",
                  gap: 14,
                  marginTop: 14,
                }}
              >
                {SHORTCUTS.map(({ to, label, sub, Icon, bg, fg }, si) => (
                  <Link
                    key={label}
                    to={to}
                    style={{
                      ...card,
                      height: 240,
                      padding: 20,
                      boxSizing: "border-box",
                      textDecoration: "none",
                      color: "#0a1e4e",
                      position: "relative",
                    }}
                  >
                    <span
                      style={{
                        width: 72,
                        height: 72,
                        borderRadius: 18,
                        background: bg,
                        color: fg,
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      <Icon size={36} />
                    </span>
                    <div style={{ fontSize: 23, fontWeight: 900, marginTop: 20 }}>{label}</div>
                    <div
                      style={{
                        fontSize: 13,
                        color: "#64748b",
                        marginTop: 7,
                        whiteSpace: "nowrap",
                        lineHeight: 1.5,
                      }}
                    >
                      {data.shortcutSubs[si] ?? sub}
                    </div>
                    <ChevronLeft
                      size={20}
                      color="#94a3b8"
                      style={{ position: "absolute", left: 18, bottom: 18 }}
                    />
                  </Link>
                ))}
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #dbe4f2",
  borderRadius: 18,
  boxShadow: "0 4px 14px rgba(15,45,110,.05)",
};
const iconBox: React.CSSProperties = {
  width: 58,
  height: 58,
  borderRadius: 14,
  display: "grid",
  placeItems: "center",
};
const dot: React.CSSProperties = {
  display: "inline-block",
  width: 10,
  height: 10,
  borderRadius: "50%",
  background: "#2563eb",
  marginLeft: 6,
};
const blueDot: React.CSSProperties = {
  width: 9,
  height: 9,
  borderRadius: "50%",
  background: "#2563eb",
  flex: "0 0 9px",
};
const alertRow: React.CSSProperties = {
  height: 72,
  display: "flex",
  alignItems: "center",
  gap: 9,
  borderBottom: "1px solid #edf2f8",
  boxSizing: "border-box",
};
const alertImg: React.CSSProperties = {
  width: 44,
  height: 44,
  objectFit: "cover",
  borderRadius: 10,
  border: "1px solid #e2e8f0",
};
const smallBtn: React.CSSProperties = {
  border: "1px solid #93c5fd",
  color: "#2563eb",
  borderRadius: 9,
  padding: "6px 7px",
  fontSize: 12,
  fontWeight: 800,
  textDecoration: "none",
  whiteSpace: "nowrap",
  background: "#fff",
};

function Kpi({
  label,
  value,
  delta,
  foot,
  Icon,
  bg,
  fg,
  spark,
}: {
  label: string;
  value: string;
  delta: string;
  foot: React.ReactNode;
  Icon: typeof ShoppingCart;
  bg: string;
  fg: string;
  spark?: boolean;
}) {
  return (
    <article
      style={{
        ...card,
        position: "relative",
        padding: 24,
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ fontSize: 22, fontWeight: 800 }}>{label}</div>
        <span style={{ ...iconBox, background: bg, color: fg }}>
          <Icon size={30} />
        </span>
      </div>
      <div style={{ fontSize: 45, fontWeight: 900, marginTop: 30, whiteSpace: "nowrap" }}>
        {value}
      </div>
      <span
        style={{
          display: "inline-block",
          background: "#dcfce7",
          color: "#16a34a",
          borderRadius: 9,
          padding: "5px 14px",
          fontWeight: 900,
          fontSize: 17,
          marginTop: 14,
        }}
      >
        {delta === "0%" ? delta : `↑ ${delta}`}
      </span>
      <div style={{ fontSize: 16, color: "#475569", marginTop: 10 }}>مقارنة بالأمس</div>
      {spark ? (
        <svg
          viewBox="0 0 280 62"
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", height: 62 }}
        >
          <path
            d="M0,52 L22,48 L42,54 L62,42 L82,46 L102,36 L122,42 L142,30 L162,36 L182,24 L202,30 L222,18 L242,24 L262,12 L280,16 L280,62 L0,62 Z"
            fill="rgba(34,197,94,.13)"
          />
          <path
            d="M0,52 L22,48 L42,54 L62,42 L82,46 L102,36 L122,42 L142,30 L162,36 L182,24 L202,30 L222,18 L242,24 L262,12 L280,16"
            fill="none"
            stroke="#22c55e"
            strokeWidth="3"
          />
        </svg>
      ) : (
        <div
          style={{
            position: "absolute",
            right: 24,
            left: 24,
            bottom: 0,
            height: 58,
            borderTop: "1px solid #e8eef7",
            display: "flex",
            alignItems: "center",
            fontSize: 16,
            color: "#475569",
          }}
        >
          {foot}
        </div>
      )}
    </article>
  );
}

function AlertHead({
  title,
  count,
  bg,
  fg,
  Icon,
}: {
  title: string;
  count: string;
  bg: string;
  fg: string;
  Icon: typeof Bell;
}) {
  return (
    <div
      style={{
        height: 46,
        background: bg,
        borderRadius: 11,
        marginTop: 16,
        padding: "0 14px",
        display: "flex",
        alignItems: "center",
        gap: 10,
        boxSizing: "border-box",
      }}
    >
      <span
        style={{
          background: fg,
          color: "#fff",
          borderRadius: 8,
          minWidth: 30,
          height: 26,
          display: "grid",
          placeItems: "center",
          fontWeight: 900,
          fontSize: 15,
        }}
      >
        {count}
      </span>
      <span style={{ flex: 1, fontSize: 19, fontWeight: 900 }}>{title}</span>
      <Icon size={23} color={fg} />
    </div>
  );
}
