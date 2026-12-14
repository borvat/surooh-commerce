import type { SyncState } from "./sync-engine";

export const syncStateLabels: Record<
  SyncState,
  [string, "success" | "warning" | "danger" | "neutral"]
> = {
  queued: ["في الطابور", "neutral"],
  running: ["قيد التنفيذ", "warning"],
  retry_wait: ["بانتظار إعادة المحاولة", "warning"],
  awaiting_confirmation: ["تأكيد مطلوب", "warning"],
  succeeded: ["مكتملة", "success"],
  partial: ["مكتملة جزئيًا", "warning"],
  failed: ["فشلت", "danger"],
  cancelled: ["ألغيت", "neutral"],
};
export const syncErrorLabels: Record<string, string> = {
  RATE_LIMIT: "حد طلبات Bol",
  UPSTREAM_UNAVAILABLE: "خدمة Bol غير متاحة",
  NETWORK: "انقطاع الاتصال",
  AUTHORIZATION: "مشكلة في صلاحيات الحساب",
  INVALID_RESPONSE: "رد غير صالح من Bol",
  INTERNAL: "تعذر إكمال الخطوة",
  EMPTY_SNAPSHOT: "قائمة عروض فارغة",
  CONNECTION_OR_SNAPSHOT_CHANGED: "تغيّر الربط أو نسخة العروض",
  LEASE_EXHAUSTED: "انتهت محاولات الاستئناف",
};
export const syncReasonLabels: Record<string, string> = {
  DRIFT: "فرق قابل للمعاينة",
  MATCHED: "متطابق",
  ACCOUNT_UNVERIFIED: "الحساب غير مؤهل",
  FBB: "يديره Bol",
  INACTIVE: "عرض غير نشط",
  UNCONFIRMED: "ربط غير مؤكد",
  NO_STOCK_MODEL: "لا يوجد نموذج مخزون مؤكد",
  STALE_SNAPSHOT: "بيانات غير حديثة",
  UNKNOWN_REMOTE: "مخزون Bol غير معروف",
  MISSING_MASTER_REFERENCE: "مرجع أساسي مفقود",
};
