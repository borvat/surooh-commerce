import { Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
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
  PackageOpen,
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
  openOrders: string;
  openFoot: string;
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
    q?: string;
  }[];
  bestTotal: string;
  bestDelta: string;
  alertTotal: string;
  review: { title: string; sub: string; badge: string; tone: string; href?: string }[];
  zero: { title: string; sub: string; img: string; href?: string; orderHref?: string }[];
  reorder: { title: string; sub: string; img: string; href?: string; orderHref?: string }[];
  reviewCount: string;
  zeroCount: string;
  reorderCount: string;
  searchIndex?: { name: string; sub: string; img: string | null; q: string }[];
};

const NAV = [
  { to: "/dashboard", label: "لوحة التحكم", Icon: ShoppingCart, active: true },
  { to: "/mothers", label: "المنتجات", Icon: Layers, active: false },
  { to: "/warehouse", label: "المخزون", Icon: Package, active: false },
  { to: "/orders", label: "الطلبات", Icon: ShoppingCart, active: false },
  { to: "/channels", label: "القنوات", Icon: Share2, active: false },
  { to: "/traders", label: "التجار", Icon: Users, active: false },
  { to: "/finance", label: "المالية والفواتير", Icon: BarChart3, active: false },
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
    to: "/orders",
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
    label: "التجار",
    sub: "بيانات التجار والمشتريات",
    Icon: Users,
    bg: "#dcfce7",
    fg: "#16a34a",
  },
  {
    to: "/finance",
    label: "المالية والفواتير",
    sub: "فواتير bol وتقارير المبيعات",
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

export function HomeApproved({ data: raw, onRefresh }: { data: HomeData; onRefresh?: () => void }) {
  const navigate = useNavigate();
  const go = (href: string) => navigate({ to: href as never });
  const [menu, setMenu] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [hiddenShortcuts, setHiddenShortcuts] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("home-hidden-shortcuts") ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const toggleShortcut = (label: string) =>
    setHiddenShortcuts((prev) => {
      const next = prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label];
      try {
        localStorage.setItem("home-hidden-shortcuts", JSON.stringify(next));
      } catch {
        /* private mode */
      }
      return next;
    });
  const results = (raw.searchIndex ?? [])
    .filter((r) => {
      const q = query.trim().toLowerCase();
      return q && `${r.name} ${r.sub} ${r.q}`.toLowerCase().includes(q);
    })
    .slice(0, 8);
  const openSearch = (q: string) => {
    setSearchOpen(false);
    go(`/mothers?search=${encodeURIComponent(q)}`);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      }
      if (e.key === "Escape") {
        setMenu(null);
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const signOut = async () => {
    await supabase.auth.signOut();
    go("/auth");
  };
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
          <Link
            to="/dashboard"
            style={{ textAlign: "center", color: "#fff", textDecoration: "none", display: "block" }}
          >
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
          </Link>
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
          <div style={{ position: "relative", marginTop: 18 }}>
            {menu === "sideUser" && (
              <div style={{ ...menuBox, bottom: 62, right: 0, width: 190 }}>
                <MenuItem label="المستخدمون والصلاحيات" onClick={() => go("/users")} />
                <MenuItem label="الإعدادات" onClick={() => go("/settings")} />
                <MenuItem label="تسجيل الخروج" onClick={signOut} />
              </div>
            )}
            <button
              type="button"
              onClick={() => setMenu(menu === "sideUser" ? null : "sideUser")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                background: "none",
                border: 0,
                color: "#fff",
                cursor: "pointer",
                fontFamily: "inherit",
                padding: 0,
                textAlign: "right",
              }}
            >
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
            </button>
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
              <Link to="/dashboard" style={{ color: "#334155", textDecoration: "none" }}>
                الرئيسية
              </Link>{" "}
              <span style={{ color: "#94a3b8" }}>‹</span>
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
              {menu === "user" && (
                <div style={{ ...menuBox, top: 62, left: 0, width: 220 }}>
                  <MenuItem label="المستخدمون والصلاحيات" onClick={() => go("/users")} />
                  <MenuItem label="تسجيل المتجر" onClick={() => go("/store")} />
                  <MenuItem label="الإعدادات" onClick={() => go("/settings")} />
                  <MenuItem label="تسجيل الخروج" onClick={signOut} />
                </div>
              )}
              <button
                type="button"
                aria-label="قائمة المستخدم"
                onClick={() => setMenu(menu === "user" ? null : "user")}
                style={{
                  background: "none",
                  border: 0,
                  cursor: "pointer",
                  padding: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  fontFamily: "inherit",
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
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: "#0a1e4e" }}>
                    {data.userName}
                  </div>
                  <div style={{ fontSize: 13, color: "#64748b" }}>مدير النظام</div>
                </div>
              </button>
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
                ref={searchRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && query.trim()) openSearch(results[0]?.q ?? query.trim());
                }}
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
              {searchOpen && query.trim() && (
                <span
                  style={{
                    ...menuBox,
                    top: 58,
                    right: 0,
                    width: 545,
                    maxHeight: 420,
                    overflowY: "auto",
                    padding: 8,
                  }}
                >
                  {results.length === 0 && (
                    <span
                      style={{
                        display: "block",
                        padding: "12px 14px",
                        fontSize: 16,
                        color: "#64748b",
                      }}
                    >
                      لا نتائج لـ«{query.trim()}» — Enter للبحث في المنتجات
                    </span>
                  )}
                  {results.map((r) => (
                    <button
                      key={r.q + r.name}
                      type="button"
                      onClick={() => openSearch(r.q)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        width: "100%",
                        background: "none",
                        border: 0,
                        borderBottom: "1px solid #edf2f8",
                        padding: "9px 10px",
                        cursor: "pointer",
                        fontFamily: "inherit",
                        textAlign: "right",
                      }}
                    >
                      {r.img ? (
                        <img
                          src={r.img}
                          alt=""
                          style={{ width: 46, height: 46, objectFit: "cover", borderRadius: 10 }}
                        />
                      ) : (
                        <span
                          style={{
                            width: 46,
                            height: 46,
                            borderRadius: 10,
                            background: "#f1f5f9",
                            display: "grid",
                            placeItems: "center",
                            color: "#94a3b8",
                          }}
                        >
                          <Package size={22} />
                        </span>
                      )}
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span
                          style={{
                            display: "block",
                            fontSize: 16,
                            fontWeight: 800,
                            color: "#0a1e4e",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {r.name}
                        </span>
                        <span
                          style={{ display: "block", fontSize: 13, color: "#64748b", marginTop: 2 }}
                        >
                          {r.sub}
                        </span>
                      </span>
                      <ChevronLeft size={18} color="#94a3b8" />
                    </button>
                  ))}
                </span>
              )}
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
                {menu === "bell" && (
                  <span
                    style={{
                      ...menuBox,
                      top: 42,
                      left: -10,
                      width: 340,
                      padding: 10,
                      display: "block",
                    }}
                  >
                    <span
                      style={{
                        display: "block",
                        fontSize: 17,
                        fontWeight: 900,
                        padding: "4px 10px 10px",
                      }}
                    >
                      تنبيهات تحتاج مراجعة ({data.alertTotal})
                    </span>
                    <MenuItem
                      label={`تحتاج مراجعة — ${data.reviewCount}`}
                      onClick={() => go("/mothers?filter=review")}
                    />
                    <MenuItem
                      label={`صفر مخزون — ${data.zeroCount}`}
                      onClick={() => go("/mothers?filter=zero")}
                    />
                    <MenuItem
                      label={`إعادة طلب قريب — ${data.reorderCount}`}
                      onClick={() => go("/mothers?filter=reorder")}
                    />
                    <MenuItem
                      label="عرض جميع التنبيهات"
                      onClick={() => go("/mothers?filter=alerts")}
                    />
                  </span>
                )}
                <button
                  type="button"
                  aria-label="التنبيهات"
                  onClick={() => setMenu(menu === "bell" ? null : "bell")}
                  style={{
                    background: "none",
                    border: 0,
                    cursor: "pointer",
                    padding: 0,
                    display: "block",
                  }}
                >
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
                </button>
              </span>
              <span style={{ position: "relative" }}>
                {menu === "help" && (
                  <span
                    style={{
                      ...menuBox,
                      top: 42,
                      left: -10,
                      width: 260,
                      padding: 10,
                      display: "block",
                    }}
                  >
                    <MenuItem label="الدعم والمحادثة" onClick={() => go("/chat")} />
                    <MenuItem label="القنوات والمزامنة" onClick={() => go("/channels")} />
                    <MenuItem label="تسجيل المتجر" onClick={() => go("/store")} />
                    <MenuItem label="الإعدادات" onClick={() => go("/settings")} />
                  </span>
                )}
                <button
                  type="button"
                  aria-label="المساعدة"
                  onClick={() => setMenu(menu === "help" ? null : "help")}
                  style={{
                    background: "none",
                    border: 0,
                    cursor: "pointer",
                    padding: 0,
                    display: "block",
                  }}
                >
                  <CircleHelp size={27} color="#2563eb" />
                </button>
              </span>
            </div>
          </header>

          <div style={{ padding: "22px 26px 0", boxSizing: "border-box" }}>
            <div style={{ display: "flex", gap: 14, height: 54 }}>
              <Link
                to={"/order-flow?section=new" as never}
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
              <div style={{ position: "relative" }}>
                {menu === "date" && (
                  <div style={{ ...menuBox, top: 62, right: 0, width: 280, padding: 10 }}>
                    <MenuItem
                      label="تحديث بيانات اليوم الآن"
                      onClick={() => {
                        setMenu(null);
                        onRefresh?.();
                      }}
                    />
                    <MenuItem label="طلبات اليوم" onClick={() => go("/orders")} />
                    <MenuItem label="تقارير المبيعات" onClick={() => go("/finance")} />
                    <MenuItem
                      label="الأكثر مبيعاً"
                      onClick={() => go("/order-flow?section=best")}
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setMenu(menu === "date" ? null : "date")}
                  style={{
                    width: 315,
                    height: 54,
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    borderRadius: 13,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 12,
                    fontSize: 18,
                    fontWeight: 700,
                    cursor: "pointer",
                    fontFamily: "inherit",
                    color: "#0a1e4e",
                  }}
                >
                  {data.dateLabel} <ChevronDown size={19} />
                </button>
              </div>
            </div>

            {/* KPI */}
            <section
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(5,1fr)",
                gap: 18,
                marginTop: 22,
                height: 330,
              }}
            >
              <Kpi
                href="/orders"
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
                href="/orders"
                label="طلبات مفتوحة"
                value={data.openOrders}
                delta="بدها معالجة"
                deltaCaption="كل المفتوح على bol"
                foot={
                  <>
                    <i style={dot} /> {data.openFoot}
                  </>
                }
                Icon={PackageOpen}
                bg="#fef3c7"
                fg="#d97706"
              />
              <Kpi
                href="/finance"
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
                href="/finance"
                label="الربح اليوم"
                value={data.profit}
                delta={data.profitDelta}
                foot={data.profitMargin}
                Icon={TrendingUp}
                bg="#f3e8ff"
                fg="#9333ea"
              />
              <article
                onClick={() => go("/orders")}
                style={{
                  ...card,
                  cursor: "pointer",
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
                  to="/orders"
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
                    to={"/order-flow?section=best" as never}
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
                        onClick={() => go("/order-flow?section=best")}
                        style={{
                          cursor: "pointer",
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
                      onClick={() => b.q && openSearch(b.q)}
                      style={{
                        cursor: b.q ? "pointer" : undefined,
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
                  onClick={() => go("/order-flow?section=best")}
                  style={{
                    cursor: "pointer",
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
                  href="/mothers?filter=review"
                  title="تحتاج مراجعة"
                  count={data.reviewCount}
                  bg="#fff7e8"
                  fg="#d97706"
                  Icon={TriangleAlert}
                />
                {data.review.map((r, ri) => (
                  <div
                    key={r.title + ri}
                    onClick={() => r.title !== "—" && go(r.href ?? "/mothers?filter=review")}
                    style={{ ...alertRow, cursor: r.title !== "—" ? "pointer" : undefined }}
                  >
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
                  href="/mothers?filter=zero"
                  title="صفر مخزون"
                  count={data.zeroCount}
                  bg="#fff1f2"
                  fg="#dc2626"
                  Icon={Package}
                />
                {data.zero.map((r, ri) => (
                  <div
                    key={r.title + ri}
                    onClick={() => r.title !== "—" && go(r.href ?? "/mothers?filter=zero")}
                    style={{ ...alertRow, cursor: r.title !== "—" ? "pointer" : undefined }}
                  >
                    {r.title !== "—" ? (
                      <Link
                        to={(r.orderHref ?? "/traders") as never}
                        onClick={(e) => e.stopPropagation()}
                        style={smallBtn}
                      >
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
                  href="/mothers?filter=reorder"
                  title="إعادة طلب قريب"
                  count={data.reorderCount}
                  bg="#eff6ff"
                  fg="#2563eb"
                  Icon={RefreshCcw}
                />
                {data.reorder.map((r, ri) => (
                  <div
                    key={r.title + ri}
                    onClick={() => r.title !== "—" && go(r.href ?? "/mothers?filter=reorder")}
                    style={{ ...alertRow, cursor: r.title !== "—" ? "pointer" : undefined }}
                  >
                    {r.title !== "—" ? (
                      <Link
                        to={(r.orderHref ?? "/traders") as never}
                        onClick={(e) => e.stopPropagation()}
                        style={smallBtn}
                      >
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
                  to={"/mothers?filter=alerts" as never}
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
                <span style={{ position: "relative" }}>
                  {menu === "shortcuts" && (
                    <span
                      style={{
                        ...menuBox,
                        top: 42,
                        left: 0,
                        width: 280,
                        padding: 12,
                        display: "block",
                      }}
                    >
                      <span
                        style={{
                          display: "block",
                          fontSize: 16,
                          fontWeight: 900,
                          padding: "2px 8px 10px",
                        }}
                      >
                        إظهار الاختصارات
                      </span>
                      {SHORTCUTS.map((sc) => (
                        <label
                          key={sc.label}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            padding: "8px",
                            fontSize: 16,
                            fontWeight: 700,
                            cursor: "pointer",
                            borderTop: "1px solid #edf2f8",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={!hiddenShortcuts.includes(sc.label)}
                            onChange={() => toggleShortcut(sc.label)}
                            style={{ width: 19, height: 19, accentColor: "#2563eb" }}
                          />
                          {sc.label}
                        </label>
                      ))}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setMenu(menu === "shortcuts" ? null : "shortcuts")}
                    style={{
                      color: "#334155",
                      fontSize: 17,
                      fontWeight: 700,
                      display: "flex",
                      gap: 8,
                      alignItems: "center",
                      background: "none",
                      border: 0,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      padding: 0,
                    }}
                  >
                    <Settings size={20} color="#2563eb" /> تخصيص الاختصارات
                  </button>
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
                {SHORTCUTS.map(({ to, label, sub, Icon, bg, fg }, si) =>
                  hiddenShortcuts.includes(label) ? null : (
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
                  ),
                )}
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}

const menuBox: React.CSSProperties = {
  position: "absolute",
  zIndex: 60,
  background: "#fff",
  border: "1px solid #dbe4f2",
  borderRadius: 14,
  boxShadow: "0 18px 40px rgba(10,30,78,.18)",
  padding: 8,
  boxSizing: "border-box",
};

function MenuItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
        background: "none",
        border: 0,
        borderRadius: 9,
        padding: "10px 12px",
        fontSize: 16,
        fontWeight: 700,
        color: "#0a1e4e",
        cursor: "pointer",
        fontFamily: "inherit",
        textAlign: "right",
      }}
    >
      {label}
      <ChevronLeft size={17} color="#94a3b8" />
    </button>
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
  href,
  label,
  value,
  delta,
  foot,
  Icon,
  bg,
  fg,
  spark,
  deltaCaption = "مقارنة بالأمس",
}: {
  href: string;
  label: string;
  value: string;
  delta: string;
  foot: React.ReactNode;
  Icon: typeof ShoppingCart;
  bg: string;
  fg: string;
  spark?: boolean;
  deltaCaption?: string;
}) {
  const navigate = useNavigate();
  return (
    <article
      onClick={() => navigate({ to: href as never })}
      style={{
        ...card,
        cursor: "pointer",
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
        {/^\d/.test(delta) && delta !== "0%" ? `↑ ${delta}` : delta}
      </span>
      <div style={{ fontSize: 16, color: "#475569", marginTop: 10 }}>{deltaCaption}</div>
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
  href,
  title,
  count,
  bg,
  fg,
  Icon,
}: {
  href: string;
  title: string;
  count: string;
  bg: string;
  fg: string;
  Icon: typeof Bell;
}) {
  const navigate = useNavigate();
  return (
    <div
      onClick={() => navigate({ to: href as never })}
      style={{
        cursor: "pointer",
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
