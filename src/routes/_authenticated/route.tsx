import { Workspace } from "@/components/commerce/workspace";
import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Home,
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

function Shell() {
  const q = useMe();
  const client = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        event === "SIGNED_OUT" ||
        (session?.user.id && q.data?.id && session.user.id !== q.data.id)
      ) {
        client.clear();
        void navigate({ to: "/auth", replace: true });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [client, navigate, q.data?.id]);
  if (q.isLoading)
    return (
      <div className="blank" role="status">
        جارٍ تحميل صلاحياتك…
      </div>
    );
  if (q.isError || !q.data?.role)
    return (
      <section className="blank">
        <h1>{q.isError ? "تعذّر التحقق من صلاحياتك" : "لا توجد عضوية نشطة"}</h1>
        <p>{q.isError ? "تأكد من الاتصال وحاول مجددًا" : "تواصل مع مشرف شركتك لتفعيل حسابك"}</p>
        <button onClick={() => void q.refetch()}>إعادة المحاولة</button>
        <button
          onClick={async () => {
            await supabase.auth.signOut();
            client.clear();
            void navigate({ to: "/auth", replace: true });
          }}
        >
          تسجيل الخروج
        </button>
      </section>
    );
  return (
    <Workspace
      key={q.data.id + q.data.orgId}
      tools={NAV.map(({ to, label, Icon }) => [to, label, Icon])}
    >
      {import.meta.env["VITE_ISOLATED_DEMO"] !== "true" &&
        q.data.sections.includes("القنوات") &&
        (q.data.role === "admin" || q.data.role === "owner") && <AutoSyncScheduler />}
      <Outlet />
    </Workspace>
  );
}
