import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SyncControlCenter } from "@/components/app/sync-control-center";
import type { ControlOverview, ControlAccount } from "@/lib/sync-control";

const row: ControlAccount = {
  id: "account-fixture",
  organization_id: "org-fixture",
  code: "SHOP-01",
  account_name: "متجر تجريبي للاختبار",
  active: true,
  is_demo: false,
  verified: true,
  can_manage: false,
  last_product_sync_at: "2026-12-14T12:00:00Z",
  bol_import_state: "succeeded",
  bol_fbb_state: "synced",
  bol_fbb_synced_at: "2026-12-14T12:00:00Z",
  job_id: "job-fixture",
  job_state: "succeeded",
  job_phase: "catalog",
  job_attempt: 0,
  retry_at: null,
  lease_until: null,
  job_updated_at: "2026-12-14T12:00:00Z",
  error_code: null,
  job_active: false,
  freshness: "fresh",
  offers: 200,
  matched: 150,
  drift: 10,
  review: 20,
  fbb_excluded: 20,
  health: "DRIFT",
  priority: 3,
  needs_attention: true,
};
function overview(mode: string): ControlOverview {
  const account = { ...row, can_manage: mode === "admin" };
  return {
    as_of: "2026-12-14T12:00:00Z",
    count: 1,
    rows: [account],
    alerts: [account],
    summary: {
      accounts: 1,
      verified: 1,
      active_jobs: 0,
      attention: 1,
      fresh: 1,
      drift: 10,
      review: 20,
      offers: 200,
      matched: 150,
      fbb_excluded: 20,
    },
  };
}
export function renderControlFixture(mode: "admin" | "viewer" | "empty" | "loading" | "error") {
  const q = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } },
  });
  const key = ["sync-control", "overview", "ALL", "", 0];
  if (mode === "admin" || mode === "viewer") q.setQueryData(key, overview(mode));
  if (mode === "empty")
    q.setQueryData(key, {
      ...overview(mode),
      count: 0,
      rows: [],
      alerts: [],
      summary: {
        accounts: 0,
        verified: 0,
        active_jobs: 0,
        attention: 0,
        fresh: 0,
        drift: 0,
        review: 0,
        offers: 0,
        matched: 0,
        fbb_excluded: 0,
      },
    });
  if (mode === "error") {
    // A previous successful read can coexist with a failed refetch; do not present stale rows as current.
    q.setQueryData(key, overview("viewer"));
    const query = q.getQueryCache().build(q, {
      queryKey: key,
      queryFn: async () => {
        throw Error("Fixture error");
      },
    });
    query.setState({ status: "error", error: new Error("Fixture error"), fetchStatus: "idle" });
  }
  try {
    return renderToStaticMarkup(
      <QueryClientProvider client={q}>
        <div dir="rtl">
          <SyncControlCenter />
        </div>
      </QueryClientProvider>,
    );
  } finally {
    q.clear();
  }
}
