/**
 * Automatic bol sync scheduling (pure): a connected channel syncs itself on
 * its interval — offers/stock and orders — with exponential backoff on
 * failure. The manual button is only a fallback.
 */

export type SyncChannelState = {
  status?: string | null;
  auto_sync_enabled?: boolean | null;
  sync_interval_minutes?: number | null;
  next_sync_at?: string | null;
  last_auto_sync_at?: string | null;
  last_product_sync_at?: string | null;
  sync_status?: string | null;
  sync_locked_until?: string | null;
  sync_failures?: number | null;
};

export const DEFAULT_SYNC_INTERVAL_MINUTES = 15;

export function clampInterval(minutes: number | null | undefined): number {
  const m = Math.trunc(minutes ?? DEFAULT_SYNC_INTERVAL_MINUTES);
  return Math.max(5, Math.min(1440, Number.isFinite(m) ? m : DEFAULT_SYNC_INTERVAL_MINUTES));
}

/** Is this channel due for an automatic sync right now? */
export function isSyncDue(c: SyncChannelState, now: Date = new Date()): boolean {
  if (c.auto_sync_enabled === false) return false;
  if (c.status !== "connected") return false;
  if (c.sync_status === "running") {
    // A stuck lock expires so sync never wedges forever.
    if (c.sync_locked_until && new Date(c.sync_locked_until) > now) return false;
  }
  if (!c.next_sync_at) return true;
  return new Date(c.next_sync_at) <= now;
}

/** Next scheduled sync after a success. */
export function nextSyncAfterSuccess(c: SyncChannelState, now: Date = new Date()): Date {
  return new Date(now.getTime() + clampInterval(c.sync_interval_minutes) * 60_000);
}

/** Next retry after a failure: 5m, 10m, 20m … capped at 2h. */
export function nextSyncAfterFailure(failures: number, now: Date = new Date()): Date {
  const minutes = Math.min(120, 5 * 2 ** Math.max(0, failures - 1));
  return new Date(now.getTime() + minutes * 60_000);
}

export function syncStatusLabel(c: SyncChannelState): string {
  if (c.auto_sync_enabled === false) return "المزامنة التلقائية متوقفة";
  if (c.sync_status === "running") return "جارٍ المزامنة الآن…";
  if (c.sync_status === "error") return "آخر مزامنة فشلت — ستُعاد تلقائياً";
  return `مزامنة تلقائية كل ${clampInterval(c.sync_interval_minutes)} دقيقة`;
}
