import type { SyncState, SyncPhase } from "./sync-engine";

export type ControlHealth =
  | "DEMO"
  | "DISABLED"
  | "DISABLED_PENDING"
  | "UNVERIFIED"
  | "CONFIRM_EMPTY"
  | "LEASE_EXPIRED"
  | "RETRY_READY"
  | "FAILED"
  | "PARTIAL"
  | "RETRY_WAIT"
  | "RUNNING"
  | "QUEUED"
  | "STALE_DATA"
  | "DRIFT"
  | "REVIEW"
  | "HEALTHY";
export type Freshness = "never" | "stale" | "not_current" | "fresh";
export type ControlAccount = {
  id: string;
  organization_id: string;
  code: string;
  account_name: string;
  active: boolean;
  is_demo: boolean;
  verified: boolean;
  can_manage: boolean;
  last_product_sync_at: string | null;
  bol_import_state: string;
  bol_fbb_state: string;
  bol_fbb_synced_at: string | null;
  job_id: string | null;
  job_state: SyncState | null;
  job_phase: SyncPhase | null;
  job_attempt: number | null;
  retry_at: string | null;
  lease_until: string | null;
  job_updated_at: string | null;
  error_code: string | null;
  job_active: boolean;
  freshness: Freshness;
  offers: number;
  matched: number;
  drift: number;
  review: number;
  fbb_excluded: number;
  health: ControlHealth;
  priority: number;
  needs_attention: boolean;
};
export type ControlSummary = {
  accounts: number;
  verified: number;
  active_jobs: number;
  attention: number;
  fresh: number;
  drift: number;
  review: number;
  offers: number;
  matched: number;
  fbb_excluded: number;
};
export type ControlPage<T> = { as_of: string; count: number; rows: T[] };
export type ControlOverview = ControlPage<ControlAccount> & {
  summary: ControlSummary;
  alerts: ControlAccount[];
};
export type ControlJob = {
  id: string;
  channel_id: string;
  code: string;
  account_name: string;
  state: SyncState;
  phase: SyncPhase;
  attempt: number;
  available_at: string;
  lease_until: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  error_code: string | null;
  catalog_processed: number;
  catalog_failed: number;
  catalog_stale: number;
  imported: number | null;
};
export type ControlDrift = {
  id: string;
  channel_id: string;
  code: string;
  account_name: string;
  external_offer_id: string | null;
  external_ean: string | null;
  product_sku: string | null;
  fulfillment_method: "FBR" | "FBB";
  mapping_status: string;
  observed_qty: number | null;
  desired_qty: number | null;
  observed_reference: string | null;
  desired_reference: string | null;
  last_synced_at: string | null;
  reason: string;
};

type Tone = "success" | "warning" | "danger" | "neutral";
export const controlHealthLabels: Record<ControlHealth, [string, Tone, string]> = {
  DEMO: ["تجريبي", "neutral", "حساب تجريبي، مستبعد من مؤشرات العروض."],
  DISABLED: ["غير نشط", "neutral", "الحساب معطّل."],
  DISABLED_PENDING: ["عملية معلّقة", "danger", "الحساب معطّل ولكن لديه عملية نشطة يمكن إلغاؤها."],
  UNVERIFIED: ["الربط غير متحقق", "danger", "تحقق من ربط الحساب وهوية التاجر."],
  CONFIRM_EMPTY: ["تأكيد مطلوب", "danger", "قائمة عروض فارغة؛ راجعها قبل اعتمادها."],
  LEASE_EXPIRED: ["انتهت مهلة التنفيذ", "danger", "العملية قابلة للاستئناف بعد انتهاء المهلة."],
  RETRY_READY: ["جاهزة للاستئناف", "warning", "انتهى وقت الانتظار، يمكن استئناف المحاولة."],
  FAILED: ["فشلت المزامنة", "danger", "راجع سجل العملية قبل بدء مزامنة جديدة."],
  PARTIAL: ["مزامنة جزئية", "warning", "بعض بيانات الكتالوج تحتاج إعادة إثراء."],
  RETRY_WAIT: ["انتظار إعادة المحاولة", "warning", "المحاولة التالية بعد انتهاء مدة الانتظار."],
  RUNNING: ["جارية", "neutral", "هناك خطوة قيد التنفيذ."],
  QUEUED: ["في الطابور", "neutral", "عملية جاهزة للمتابعة بإدارة المستخدم."],
  STALE_DATA: [
    "بيانات غير حديثة",
    "warning",
    "لا توجد نسخة حالية مؤكدة أو مضى عليها أكثر من 24 ساعة.",
  ],
  DRIFT: ["فروقات", "warning", "توجد فروقات مخزون أو مراجع قابلة للمعاينة."],
  REVIEW: ["تحتاج مراجعة", "warning", "توجد عروض لا تتوفر لها أدلة كافية للمقارنة."],
  HEALTHY: ["سليم", "success", "لا توجد فروقات أو حالات تستدعي الانتباه حسب آخر بيانات محفوظة."],
};
export const freshnessLabels: Record<Freshness, [string, Tone]> = {
  never: ["لم تتم القراءة", "warning"],
  stale: ["قديمة", "warning"],
  not_current: ["غير معتمدة حاليًا", "warning"],
  fresh: ["حديثة", "success"],
};

// Null must not be shown as zero, and an observed zero remains a real value.
export function displayQuantity(qty: number | null): string {
  return qty === null ? "—" : String(qty);
}
export function pageBounds(page: number, count: number, pageSize: number) {
  const last = Math.max(0, Math.ceil(count / pageSize) - 1);
  return { previous: page > 0, next: page < last, last, totalPages: last + 1 };
}

export function jobActionText(job: ControlJob, asOf: string): string | null {
  if (job.state === "awaiting_confirmation") return "تأكيد مطلوب";
  if (job.state === "queued") return "بانتظار التنفيذ";
  if (job.state === "retry_wait")
    return Date.parse(job.available_at) <= Date.parse(asOf) ? "جاهزة للاستئناف" : "انتظار";
  if (job.state === "running" && job.lease_until && Date.parse(job.lease_until) <= Date.parse(asOf))
    return "مهلة منتهية";
  return null;
}
