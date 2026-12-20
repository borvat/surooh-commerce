import {
  createFileRoute,
  Outlet,
  redirect,
  Link,
  useNavigate,
  useLocation,
  useRouterState,
} from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Home,
  LogOut,
  Boxes,
  Package,
  ShoppingCart,
  History,
  Store,
  Settings,
  Layers,
  ScanSearch,
  Warehouse,
  RefreshCcw,
  Truck,
} from "lucide-react";

const NAV = [
  { to: "/store", label: "تسجيل المتجر", Icon: Store },
  { to: "/dashboard", label: "الرئيسية", Icon: Home },
  { to: "/products", label: "منتجات bol", Icon: Package },
  { to: "/mothers", label: "المنتجات والأمّيات", Icon: Boxes },
  { to: "/review", label: "مراجعة المنتجات", Icon: ScanSearch },
  { to: "/bundles", label: "البندلات / Sets", Icon: Layers },
  { to: "/components", label: "المخزون", Icon: Boxes },
  { to: "/orders", label: "الطلبات", Icon: ShoppingCart },
  { to: "/order-flow", label: "سير الطلبات والباكبون", Icon: Truck },
  { to: "/channels", label: "حسابات bol", Icon: Store },
  { to: "/traders", label: "التجار والمشتريات", Icon: Store },
  { to: "/finance", label: "المالية وتصدير الفواتير", Icon: Layers },
  { to: "/warehouse", label: "المستودع", Icon: Warehouse },
  { to: "/mother-stock", label: "Moedervoorraad", Icon: Boxes },
  { to: "/phase2", label: "Fase 2 bol", Icon: RefreshCcw },
  { to: "/platform", label: "Platform", Icon: Layers },
  { to: "/bol-labels", label: "Bol-labels / VVB", Icon: Truck },
  { to: "/movements", label: "السجل", Icon: History },
  { to: "/users", label: "المستخدمون والصلاحيات", Icon: Settings },
  { to: "/chat", label: "الدردشة ورسائل الإدارة", Icon: History },
  { to: "/settings", label: "الإعدادات", Icon: Settings },
] as const;
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { runAutoSync } from "@/lib/bol.functions";

/**
 * Automatic bol sync scheduler: while the platform is open, due connected
 * channels sync themselves (offers/stock/orders) — no button press needed.
 * For sync with nobody logged in, POST /api/cron/bol-sync (SYNC_CRON_SECRET).
 */
function AutoSyncScheduler() {
  const run = useServerFn(runAutoSync);
  const qc = useQueryClient();
  const busy = useRef(false);
  useEffect(() => {
    let cancelled = false;
    async function tick() {
      if (busy.current || cancelled) return;
      busy.current = true;
      try {
        const r = await run();
        if (r.ran > 0) qc.invalidateQueries();
      } catch {
        // next tick retries; per-channel errors/backoff live in the DB
      } finally {
        busy.current = false;
      }
    }
    const first = setTimeout(tick, 3000);
    const timer = setInterval(tick, 60_000);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: Shell,
});

const roleAr: Record<string, string> = {
  admin: "مدير",
  warehouse: "موظف مستودع",
  viewer: "مشاهدة فقط",
  owner: "مالك",
  ops: "عمليات",
  purchasing: "مشتريات",
  accounting: "محاسبة",
  readonly: "مشاهدة فقط",
};

function Shell() {
  const { data: me } = useMe();
  const location = useLocation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }
  // Home page carries its own approved-image sidebar/layout (Sam, 2026-12-20).
  // While navigating away, the home board stays mounted until the target
  // loads; showing the shell sidebar then overlaps two sidebars. Keep the
  // shell hidden until the dashboard match is really gone.
  const onDashboard = useRouterState({
    select: (st) => st.matches.some((m) => m.routeId.includes("dashboard")),
  });
  if (location.pathname === "/dashboard" || onDashboard) {
    return (
      <>
        {me?.role ? <AutoSyncScheduler /> : null}
        <Outlet />
      </>
    );
  }
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {me?.role ? <AutoSyncScheduler /> : null}
      <aside className="hidden w-60 shrink-0 flex-col bg-[#00175f] text-white md:flex">
        <div className="px-4 py-6 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-blue-300/50 text-3xl">
            ⬡
          </div>
          <div className="mt-2 text-3xl font-extrabold">منصتي</div>
          <div className="text-xs text-blue-200">لوحة إدارة المنتجات</div>
        </div>
        <nav className="flex-1 space-y-1 p-2 text-[15px]">
          {NAV.map(({ to, label, Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-3 rounded-xl px-4 py-3 font-semibold text-blue-50 hover:bg-white/10"
              activeProps={{
                className: "bg-blue-600 text-white font-bold shadow",
              }}
            >
              <Icon className="h-4 w-4" /> {label}
            </Link>
          ))}
        </nav>
        <div className="mx-3 mb-3 rounded-2xl border border-blue-300/40 bg-white/5 p-4 text-center text-sm">
          <div className="font-bold">تحتاج مساعدة؟</div>
          <div className="mt-1 text-blue-200">تواصل مع الدعم الفني</div>
          <Link
            to="/chat"
            className="mt-3 block rounded-lg border border-blue-300 px-3 py-2 font-bold"
          >
            الدعم
          </Link>
        </div>
        <div className="border-t border-white/10 p-3 text-xs">
          <div className="truncate" dir="ltr">
            {me?.email}
          </div>
          <div className="text-sidebar-primary">{me?.role ? roleAr[me.role] : ""}</div>
          <button
            onClick={signOut}
            className="mt-2 flex items-center gap-1 hover:text-sidebar-accent-foreground"
          >
            <LogOut className="h-3 w-3" /> تسجيل الخروج
          </button>
        </div>
      </aside>
      <nav className="flex gap-1 overflow-x-auto bg-sidebar p-2 text-sm text-sidebar-foreground md:hidden">
        {NAV.map(({ to, label }) => (
          <Link
            key={to}
            to={to}
            className="whitespace-nowrap rounded px-3 py-1.5"
            activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
          >
            {label}
          </Link>
        ))}
      </nav>
      <main className="min-w-0 flex-1">
        {me && !me.role ? (
          <div className="p-10">
            <h1 className="text-lg font-semibold">لا يمكنك الدخول بعد</h1>
            <p className="mt-2 text-muted-foreground">
              أنت مسجّل باسم <span dir="ltr">{me.email}</span>، لكنك لست عضواً في أي شركة. اطلب من
              مدير الشركة إضافتك من صفحة الإعدادات.
            </p>
          </div>
        ) : (
          <Outlet />
        )}
      </main>
    </div>
  );
}
