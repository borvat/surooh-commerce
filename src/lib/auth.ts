import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Role } from "./inventory";

export const roles: Record<Role, string> = {
  owner: "مشرف عام",
  admin: "مشرف شركة",
  warehouse: "المستودع",
  ops: "بائع",
  purchasing: "المشتريات",
  accounting: "محاسب",
  viewer: "مشاهدة فقط",
  readonly: "مشاهدة فقط",
};
export type Company = { id: string; name: string; role: Role; sections: string[] | null };
export const sections = [
  "الرئيسية",
  "المنتجات",
  "الطلبات",
  "المستودع",
  "القنوات",
  "التجار",
  "المالية",
  "المستخدمون",
  "الدردشة",
  "الإعدادات",
];
const routes: Record<string, string[]> = {
  الرئيسية: ["dashboard"],
  المنتجات: ["products", "mothers", "review", "bundles", "mother-stock", "mappings", "import"],
  الطلبات: ["orders", "order-flow", "bol-labels", "phase2"],
  المستودع: ["warehouse", "components", "movements"],
  القنوات: ["channels", "store", "platform"],
  التجار: ["traders"],
  المالية: ["finance"],
  المستخدمون: ["users"],
  الدردشة: ["chat"],
  الإعدادات: ["settings", "diagnostics", "setup"],
};
export function routeSection(path: string) {
  const slug = path.split(/[/?]/)[1];
  return Object.keys(routes).find((key) => routes[key]?.includes(slug ?? "")) ?? "الرئيسية";
}
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    staleTime: 15000,
    refetchInterval: 30000,
    retry: 1,
    queryFn: async () => {
      const { data: u, error: authError } = await supabase.auth.getUser();
      if (authError || !u.user) throw new Error("يلزم تسجيل الدخول");
      const { error } = await supabase.rpc("bootstrap_user");
      if (error) throw error;
      const response = await supabase.rpc("my_workspace");
      if (response.error) throw response.error;
      const ws = response.data as unknown as { active: string | null; companies: Company[] };
      const company = ws.companies.find((c) => c.id === ws.active);
      return {
        email: u.user.email ?? "",
        name: u.user.user_metadata?.["full_name"] as string | undefined,
        id: u.user.id,
        role: company?.role ?? null,
        companies: ws.companies,
        orgId: company?.id ?? "",
        company,
        sections: company?.sections ?? [],
      };
    },
  });
}
export function usePermissions() {
  const { data } = useMe(),
    role = data?.role;
  const isAdmin = role === "admin" || role === "owner";
  const allowed = (section: string) => data?.sections.includes(section) ?? false;
  return {
    role,
    isAdmin,
    allowed,
    routeAllowed: (path: string) => allowed(routeSection(path)),
    canOperate: isAdmin || role === "warehouse" || role === "ops",
    canEdit: isAdmin || role === "ops",
    canPurchase: isAdmin || role === "purchasing" || role === "ops",
  };
}
