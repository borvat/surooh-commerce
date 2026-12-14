import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
export type SyncJobRow = Database["public"]["Tables"]["sync_jobs"]["Row"];
export type SyncEventRow = Database["public"]["Tables"]["sync_job_events"]["Row"];
export type PreviewRow = Database["public"]["Views"]["v_sync_preview"]["Row"];
const jobs =
  "id,organization_id,channel_id,request_id,requested_by,force_catalog,phase,state,attempt,lease_until,snapshot_at,catalog_cursor,catalog_processed,catalog_failed,catalog_stale,snapshot_result,error_code,available_at,created_at,updated_at,finished_at" as const;

export async function listSyncJobs(channelId: string, page = 0) {
  const { data, error, count } = await supabase
    .from("sync_jobs")
    .select(jobs, { count: "exact" })
    .eq("channel_id", channelId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(page * 10, page * 10 + 9);
  if (error) throw error;
  return { rows: data ?? [], count: count ?? 0 };
}

export async function listSyncEvents(channelId: string, jobId: string, page = 0) {
  const { data, error, count } = await supabase
    .from("sync_job_events")
    .select("*", { count: "exact" })
    .eq("channel_id", channelId)
    .eq("job_id", jobId)
    .order("id", { ascending: false })
    .range(page * 20, page * 20 + 19);
  if (error) throw error;
  return { rows: data ?? [], count: count ?? 0 };
}

export async function listSyncPreview(channelId: string, page = 0, filter = "DRIFT") {
  let q = supabase
    .from("v_sync_preview")
    .select("*", { count: "exact" })
    .eq("channel_id", channelId);
  if (filter === "BLOCKED") q = q.not("reason", "in", "(DRIFT,MATCHED)");
  else if (filter !== "ALL") q = q.eq("reason", filter);
  const { data, error, count } = await q.order("id").range(page * 25, page * 25 + 24);
  if (error) throw error;
  return { rows: data ?? [], count: count ?? 0 };
}
