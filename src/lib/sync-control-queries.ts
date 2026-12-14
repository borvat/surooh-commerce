import { supabase } from "@/integrations/supabase/client";
import type { ControlOverview, ControlPage, ControlJob, ControlDrift } from "./sync-control";
import type { Json } from "@/integrations/supabase/types";

// Fail closed if the migration has not been applied or the contract is unexpected.
function checkPage<T>(data: Json | null, error: unknown): ControlPage<T> {
  if (error) throw error;
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    typeof data["as_of"] !== "string" ||
    typeof data["count"] !== "number" ||
    !Array.isArray(data["rows"])
  )
    throw new Error("Invalid control center response");
  return data as unknown as ControlPage<T>;
}
export async function getControlOverview(
  filter: string,
  search: string,
  page: number,
): Promise<ControlOverview> {
  const { data, error } = await supabase.rpc("sync_control_overview", {
    _filter: filter,
    _search: search,
    _page: page,
  });
  const result = checkPage<ControlOverview["rows"][number]>(data, error) as ControlOverview;
  if (!result.summary || !Array.isArray(result.alerts))
    throw new Error("Invalid control center overview");
  return result;
}
export async function getControlJobs(
  channel: string | null,
  filter: string,
  search: string,
  page: number,
) {
  const { data, error } = await supabase.rpc("sync_control_jobs", {
    _channel: channel,
    _filter: filter,
    _search: search,
    _page: page,
  });
  return checkPage<ControlJob>(data, error);
}
export async function getControlDrift(
  channel: string | null,
  filter: string,
  search: string,
  page: number,
) {
  const { data, error } = await supabase.rpc("sync_control_drift", {
    _channel: channel,
    _filter: filter,
    _search: search,
    _page: page,
  });
  return checkPage<ControlDrift>(data, error);
}
