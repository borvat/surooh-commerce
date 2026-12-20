import { useInbox } from "@/lib/chat";
import { urlProps } from "./ui-tools";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Boxes,
  Building2,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  Headphones,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  MessagesSquare,
  Package,
  Search,
  Settings,
  Share2,
  ShoppingCart,
  Store,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from "lucide-react";
import { roles, routeSection, useMe, usePermissions } from "@/lib/auth";
import { useCatalog, usePreferences, valueOf } from "@/lib/commerce-queries";
import { supabase } from "@/integrations/supabase/client";
import { Btn, IconBtn, Jump, Thumb, Notice } from "./kit";
import { toast } from "sonner";

type Entry = [string, string, LucideIcon];
const simulations = new Set(["/mother-stock", "/bol-labels", "/phase2", "/platform"]);
const primary: Entry[] = [
  ["/dashboard", "لوحة التحكم", LayoutDashboard],
  ["/mothers", "المنتجات", Package],
  ["/warehouse", "المخزون", Layers3],
  ["/orders", "الطلبات", ShoppingCart],
  ["/channels", "القنوات", Share2],
  ["/traders", "التجار", Store],
  ["/finance", "المالية والفواتير", ChartColumn],
  ["/settings", "الإعدادات", Settings],
];
const extra: Entry[] = [
  ["/store", "تسجيل المتجر", Building2],
  ["/order-flow", "سير الطلبات", ShoppingCart],
  ["/users", "المستخدمون والصلاحيات", Users],
  ["/chat", "الدردشة والرسائل", MessagesSquare],
];
const intro: Record<string, [string, string]> = {
  dashboard: ["لوحة اليوم", "نظرة سريعة على أداء متجرك اليوم عبر جميع القنوات"],
  mothers: ["المنتجات", "إدارة الأمّيات والعروض والمخزون والأرباح في مكان واحد"],
  orders: ["الطلبات", "إدارة جميع الطلبات من القنوات والمتاجر في مكان واحد"],
  "order-flow": ["تجهيز الطلبات", "التغليف والالتقاط وتجهيز مستندات الشحن ومتابعة المرتجعات"],
  traders: ["التجار والمشتريات", "بيانات التجار وأسعار الشراء والفواتير والدفعات"],
  finance: ["المالية", "تقارير المبيعات والأرباح وتصدير الفواتير حسب الشركة"],
  warehouse: ["المستودع", "إدارة المواقع والأرفف والجرد والكميات المتاحة"],
  chat: ["الدردشة والرسائل", "تواصل مع البائعين والمستودع وتابع رسائل الإدارة وإشعارات الطلبات"],
  users: ["المستخدمون والصلاحيات", "إدارة حسابات المستخدمين وصلاحياتهم حسب الدور والشركة"],
  store: ["تسجيل المتجر", "إدارة بيانات متجرك وربطه بمنصة bol"],
  channels: ["القنوات", "عمليات المزامنة وآخر قراءة ناجحة لكل حساب"],
  settings: ["الإعدادات", "اللغة والعملة والتنبيهات والنسخ الاحتياطي"],
};
export function Brand() {
  return (
    <Jump href="/dashboard" className="brand">
      <svg
        aria-hidden="true"
        width="54"
        height="54"
        viewBox="0 0 56 56"
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="2.6"
      >
        <path d="M28 4 49 15.5v24L28 52 7 39.5v-24zM7 15.5 28 28l21-12.5M28 52V28M7 23l21 12.5L49 23M7 31l21 12.5L49 31" />
        <path d="M14 20 28 12l14 8v16L28 44l-14-8z" opacity=".8" />
      </svg>
      <strong>منصتي</strong>
      <small>لوحة إدارة المنتجات</small>
    </Jump>
  );
}
export function Workspace({ children, tools }: { children: ReactNode; tools: Entry[] }) {
  const location = useLocation();
  const path = location.pathname;
  const slug = path.split("/")[1] ?? "";
  const [title, subtitle] = intro[slug] ?? [
    tools.find((t) => t[0] === path)?.[1] ?? "مساحة العمل",
    "إدارة المتاجر والمخزون",
  ];
  const specific = new URLSearchParams(location.searchStr);
  const contextTitle =
    slug === "mothers" && specific.get("item")
      ? "المنتج الرئيسي"
      : slug === "traders" && specific.get("trader")
        ? "بطاقة التاجر"
        : slug === "order-flow" && specific.get("section") === "best"
          ? "الأكثر مبيعًا"
          : title;
  const { data: me } = useMe();
  const { routeAllowed, allowed, isAdmin } = usePermissions();
  const { catalog, mothers, parts, offers } = useCatalog();
  const { unread } = useInbox();
  const { current } = usePreferences();
  const loaded = mothers.data && parts.data && offers.data;
  const navigate = useNavigate();
  const client = useQueryClient();
  const [menu, setMenu] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const hits = !search
    ? []
    : catalog.items.filter((m) => catalog.keywords(m).includes(search)).slice(0, 8);
  const user = me?.name ?? me?.email?.split("@")[0] ?? "";
  const job = me?.role ? roles[me.role] : "";
  const show = (name: string) => setMenu((prev) => (prev === name ? "" : name));
  const go = (href: string) => {
    setMenu("");
    void navigate(urlProps(href));
  };
  const signOut = async () => {
    await client.cancelQueries();
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error(error.message);
      return;
    }
    client.clear();
    void navigate({ to: "/auth", replace: true });
  };
  useEffect(() => {
    setMenu("");
    setQuery("");
  }, [location.href]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") setMenu("");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        setMenu("search");
      }
    }
    function close(e: PointerEvent) {
      if (!(e.target as Element).closest("[data-popover]")) setMenu("");
    }
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", close);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", close);
    };
  }, []);
  const review = catalog.items.filter(catalog.review).length;
  const zero = catalog.items.filter(
    (m) => catalog.quantity(m) === 0 && m.kind !== "composite",
  ).length;
  const reorder = catalog.items.filter(catalog.reorder).length;
  const allowedPath = (to: string) => routeAllowed(to) || (to === "/users" && isAdmin);
  const entries = [...primary];
  if (extra.some((t) => t[0] === path))
    entries.splice(
      4,
      0,
      extra.find((t) => t[0] === path)!,
    );
  const profile = (
    <>
      <span className="avatar">{user.slice(0, 1).toUpperCase()}</span>
      <span className="who">
        <b>{user}</b>
        <small>{job}</small>
      </span>
    </>
  );
  return (
    <div dir="rtl" className={`workspace ${menu === "nav" ? "nav-visible" : ""}`}>
      {menu === "nav" && (
        <button
          type="button"
          className="scrim"
          onClick={() => setMenu("")}
          aria-label="إغلاق القائمة"
        />
      )}
      <aside className="side" data-popover="">
        <div className="side-inner">
          <Brand />
          <nav aria-label="الأقسام">
            {entries
              .filter(([to]) => allowedPath(to))
              .map(([to, label, Icon]) => (
                <Jump key={to} href={to} className={path === to ? "active" : ""}>
                  <Icon size={20} />
                  {label}
                </Jump>
              ))}
          </nav>
          <div className="side-end">
            {allowed("الدردشة") && (
              <div className="support">
                <Headphones size={27} />
                <b>تحتاج مساعدة؟</b>
                <span>تواصل مع الدعم الفني</span>
                <Jump href="/chat">الدعم</Jump>
              </div>
            )}
            <button
              type="button"
              className="profile"
              onClick={() => show("profile")}
              aria-label="قائمة الحساب"
            >
              {profile}
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="mast">
          <button
            className="open-nav"
            type="button"
            title="القائمة"
            aria-label="القائمة"
            aria-expanded={menu === "nav"}
            data-popover=""
            onClick={() => show("nav")}
          >
            <Menu />
          </button>
          <div className="page-title">
            <div className="crumb">
              <Jump href="/dashboard">الرئيسية</Jump>
              {path !== "/dashboard" && (
                <>
                  <span>/</span>
                  <Jump href={path}>{title}</Jump>
                </>
              )}
              <ChevronLeft size={14} />
            </div>
            <h1>{contextTitle}</h1>
            <p>
              <Boxes size={16} />
              {contextTitle === "المنتج الرئيسي"
                ? "تعديل وإدارة بيانات المنتج الأم وربط منتجاته الفرعية بالقنوات"
                : contextTitle === "بطاقة التاجر"
                  ? "بيانات التاجر وحسابه ومنتجاته المشتراة"
                  : subtitle}
            </p>
          </div>
          <div className="global-search" data-popover="">
            {import.meta.env["VITE_ISOLATED_DEMO"] === "true" && (
              <div className="lab-band">اختبار معزول · بيانات تجريبية · لا إرسال خارجي</div>
            )}
            {allowed("المنتجات") && (
              <>
                <label className="searchbox">
                  <Search size={20} />
                  <input
                    ref={input}
                    value={query}
                    aria-label="بحث المنتجات"
                    placeholder="ابحث عن منتج، أمية، SKU، EAN..."
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setMenu("search");
                    }}
                    onFocus={() => setMenu("search")}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && query.trim())
                        go(
                          hits[0]
                            ? "/mothers?item=" + hits[0].id
                            : "/mothers?search=" + encodeURIComponent(query.trim()),
                        );
                    }}
                  />
                  {query ? (
                    <IconBtn title="مسح البحث" onClick={() => setQuery("")}>
                      <X size={15} />
                    </IconBtn>
                  ) : (
                    <kbd dir="ltr">⌘K</kbd>
                  )}
                </label>
                {menu === "search" && search && (
                  <div className="popover results">
                    {hits.map((m) => (
                      <Jump key={m.id} href={"/mothers?item=" + m.id}>
                        <Thumb size={34} src={m.image_url} />
                        <span>
                          <b>{m.name}</b>
                          <small dir="ltr">
                            {m.platform_code} · {m.sku}
                          </small>
                        </span>
                      </Jump>
                    ))}
                    <Jump href={"/mothers?search=" + encodeURIComponent(query.trim())}>
                      {hits.length ? "عرض نتائج البحث" : "لا توجد نتيجة مطابقة، افتح المنتجات"}
                    </Jump>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="bar-tools" data-popover="">
            <button
              type="button"
              className="profile"
              aria-label="قائمة المستخدم"
              aria-expanded={menu === "profile"}
              onClick={() => show("profile")}
            >
              <ChevronDown size={16} />
              {profile}
            </button>
            <div className="quick">
              <IconBtn
                title="التنبيهات"
                aria-expanded={menu === "bell"}
                onClick={() => show("bell")}
              >
                <Bell size={20} />
                {current?.notifications !== false &&
                  ((loaded && allowed("المنتجات") && review + zero + reorder > 0) || !!unread) && (
                    <i className="ping" />
                  )}
              </IconBtn>
              <IconBtn
                title="المساعدة"
                aria-expanded={menu === "help"}
                onClick={() => show("help")}
              >
                <CircleHelp size={20} />
              </IconBtn>
            </div>
            {menu === "profile" && (
              <div className="popover">
                <b>
                  {user} · {job}
                </b>
                {me?.companies && me.companies.length > 1 && (
                  <label>
                    الشركة النشطة
                    <select
                      aria-label="الشركة النشطة"
                      value={me.orgId}
                      onChange={async (e) => {
                        try {
                          await valueOf(supabase.rpc("choose_company", { _org: e.target.value }));
                          await client.cancelQueries();
                          client.clear();
                          window.location.assign("/dashboard");
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      }}
                    >
                      {me.companies.map((c) => (
                        <option value={c.id} key={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {extra
                  .filter(([to]) => allowedPath(to))
                  .map(([to, name, Icon]) => (
                    <Jump key={to} href={to}>
                      <Icon size={17} />
                      {name}
                    </Jump>
                  ))}
                {allowed("الإعدادات") && (
                  <Jump href="/settings">
                    <Settings size={17} />
                    الإعدادات
                  </Jump>
                )}
                <button type="button" onClick={() => show("tools")}>
                  <Warehouse size={17} />
                  جميع أدوات المنصة
                </button>
                <button type="button" onClick={() => void signOut()}>
                  <LogOut size={17} />
                  تسجيل الخروج
                </button>
              </div>
            )}
            {menu === "tools" && (
              <div className="popover">
                {tools
                  .filter(([to]) => allowedPath(to))
                  .map(([to, name, Icon]) => (
                    <Jump key={to} href={to}>
                      <Icon size={16} />
                      {simulations.has(to) ? "محاكاة · " : ""}
                      {name}
                    </Jump>
                  ))}
              </div>
            )}
            {menu === "help" && (
              <div className="popover">
                {[
                  ["/chat", "الدعم والمحادثة"],
                  ["/channels", "القنوات والمزامنة"],
                  ["/store", "تسجيل المتجر"],
                  ["/settings", "الإعدادات"],
                ]
                  .filter(([to]) => allowedPath(to!))
                  .map(([to, name]) => (
                    <Jump key={to} href={to!}>
                      {name}
                    </Jump>
                  ))}
              </div>
            )}
            {menu === "bell" && (
              <div className="popover">
                <b>تنبيهات تحتاج مراجعة</b>
                {allowed("الدردشة") && (
                  <Jump href={unread ? "/chat?filter=unread" : "/chat"}>
                    رسائل غير مقروءة <strong>{unread ?? "—"}</strong>
                  </Jump>
                )}
                {allowed("المنتجات") ? (
                  <>
                    <Jump href="/mothers?filter=review">
                      لازم مراجعة <strong>{loaded ? review : "—"}</strong>
                    </Jump>
                    <Jump href="/mothers?filter=zero">
                      صفر مخزون <strong>{loaded ? zero : "—"}</strong>
                    </Jump>
                    <Jump href="/mothers?filter=reorder">
                      إعادة طلب قريب <strong>{loaded ? reorder : "—"}</strong>
                    </Jump>
                    <Jump href="/mothers?filter=all&view=alerts">عرض جميع التنبيهات</Jump>
                  </>
                ) : (
                  !allowed("الدردشة") && <span>لا توجد تنبيهات متاحة</span>
                )}
              </div>
            )}
          </div>
        </header>
        <main className="work">
          {allowedPath(path) ? (
            <>
              {simulations.has(path) && (
                <Notice color="amber">
                  <strong>محاكاة تعليمية · بيانات افتراضية</strong>
                  <p>
                    التغييرات هنا مؤقتة. لا تؤثّر في الطلبات أو الرصيد، ولا ترسل شيئًا إلى القنوات.
                  </p>
                </Notice>
              )}
              {children}
            </>
          ) : (
            <section className="panel blank">
              <strong>هذا القسم غير متاح ضمن صلاحياتك</strong>
              <span>راجع المشرف لتعديل حق الوصول إلى {routeSection(path)}</span>
              <Btn onClick={() => go(entries.find(([to]) => allowedPath(to))?.[0] ?? "/auth")}>
                الرجوع إلى قسم متاح
              </Btn>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
