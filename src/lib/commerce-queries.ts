import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "./auth";
import { catalogIndex, salesIndex } from "./commerce";

type Range<T> = {
  range: (
    start: number,
    end: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
};
export async function allPages<T>(build: () => Range<T>) {
  const result: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await build().range(offset, offset + 499);
    if (error) throw new Error(error.message);
    if (!data) throw new Error("تعذّر قراءة البيانات");
    result.push(...data);
    if (data.length < 500) return result;
  }
}
// React Query retains a failed refresh only for this company, user and
// current grants. A successful empty result always replaces older rows.
export function useSource<T>(
  name: string,
  build: () => Range<T>,
  enabled = true,
  frequency = 60000,
) {
  const { data: me } = useMe();
  return useQuery({
    queryKey: ["commerce", me?.id, me?.orgId, me?.companies, name],
    queryFn: () => allPages(build),
    enabled: enabled && !!me?.role,
    staleTime: 15000,
    refetchInterval: frequency || false,
    retry: 1,
  });
}
export function useCatalog() {
  const mothers = useSource("mothers", () =>
    supabase.from("mother_products").select("*").order("id"),
  );
  const offers = useSource("offers", () =>
    supabase.from("mother_child_offers").select("*").order("id"),
  );
  const parts = useSource("parts", () =>
    supabase
      .from("mother_composite_lines")
      .select("*")
      .order("composite_mother_id")
      .order("component_mother_id"),
  );
  const prices = useSource("prices", () =>
    supabase.from("supplier_product_prices").select("*").order("id"),
  );
  const catalog = useMemo(
    () => catalogIndex(mothers.data ?? [], offers.data ?? [], parts.data ?? [], prices.data ?? []),
    [mothers.data, offers.data, parts.data, prices.data],
  );
  return { catalog, mothers, offers, parts, prices, sources: [mothers, offers, parts, prices] };
}
export function useMarket() {
  const product = useCatalog();
  const channels = useSource("channels", () =>
    supabase
      .from("channel_summary")
      .select(
        "id,organization_id,name,store_name,provider,account_label,status,sync_status,sync_error,last_order_sync_at,last_auto_sync_at,sync_sources,is_demo,active",
      )
      .order("id"),
  );
  const records = useSource("retailer", () =>
    supabase.from("bol_readonly_records").select("*").eq("kind", "order").order("id"),
  );
  const orders = useSource("orders", () => supabase.from("order_workflow").select("*").order("id"));
  const lines = useSource("lines", () =>
    supabase.from("order_workflow_lines").select("*").order("id"),
  );
  const sales = useMemo(
    () =>
      salesIndex(
        product.catalog,
        channels.data ?? [],
        records.data ?? [],
        orders.data ?? [],
        lines.data ?? [],
        new Date(records.dataUpdatedAt || Date.now()),
      ),
    [product.catalog, channels.data, records.data, orders.data, lines.data, records.dataUpdatedAt],
  );
  return {
    ...product,
    channels,
    records,
    orders,
    lines,
    sales,
    sources: [...product.sources, channels, records, orders, lines],
  };
}
export async function valueOf<T>(
  request: PromiseLike<{ data: T | null; error: { message: string } | null }>,
) {
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  return data;
}
export function useChange() {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: async ({ execute }: { execute: () => Promise<unknown>; message?: string }) =>
      execute(),
    onSuccess: async (_, action) => {
      toast.success(action.message ?? "تم حفظ التغييرات");
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "تعذّر الحفظ"),
  });
  return {
    pending: mutation.isPending,
    run: (execute: () => Promise<unknown>, message = "تم حفظ التغييرات") =>
      mutation.mutate({ execute, message }),
  };
}

export function usePreferences(orgId?: string) {
  const { data: me } = useMe();
  const company = orgId || me?.orgId;
  const preferences = useSource("display-preferences", () =>
    supabase.from("display_preferences").select("*").order("organization_id"),
  );
  const current = preferences.data?.find((p) => p.organization_id === company);
  return { current, preferences };
}
export function useInspections(enabled = true) {
  return useSource(
    "inspections",
    () => supabase.from("return_inspections").select("*").order("id"),
    enabled,
  );
}
