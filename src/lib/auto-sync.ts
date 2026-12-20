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

export const DEFAULT_SYNC_INTERVAL_MINUTES = 1;

export function clampInterval(minutes: number | null | undefined): number {
  const m = Math.trunc(minutes ?? DEFAULT_SYNC_INTERVAL_MINUTES);
  return Math.max(1, Math.min(1440, Number.isFinite(m) ? m : DEFAULT_SYNC_INTERVAL_MINUTES));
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

/** Match finish_channel_sync. Anchor to the scheduled minute, not finish time. */
export function nextSyncAfterSuccess(c: SyncChannelState, started: Date = new Date()): Date {
  const utcMinute = Math.floor(started.getTime() / 60_000);
  return new Date((utcMinute + clampInterval(c.sync_interval_minutes)) * 60_000);
}

/** Next retry after a failure: 5m, 10m, 20m … capped at 2h. */
export function nextSyncAfterFailure(failures: number, now: Date = new Date()): Date {
  const minutes = Math.min(120, 5 * 2 ** Math.max(0, failures - 1));
  return new Date(now.getTime() + minutes * 60_000);
}

const ago = (iso: string, now: Date): string => {
  const mins = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return "الآن";
  if (mins === 1) return "قبل دقيقة";
  if (mins < 60) return `قبل ${mins} دقيقة`;
  return `قبل ${Math.round(mins / 60)} ساعة`;
};

/** Honest sync state: running how long, stuck, last success, next run. */
export function syncStatusLabel(c: SyncChannelState, now: Date = new Date()): string {
  if (c.auto_sync_enabled === false) return "المزامنة التلقائية متوقفة";
  if (c.sync_status === "running") {
    // Lock is set 10 minutes ahead at run start, so start = lock - 10m.
    const started = c.sync_locked_until
      ? new Date(new Date(c.sync_locked_until).getTime() - 10 * 60_000)
      : null;
    if (c.sync_locked_until && new Date(c.sync_locked_until) <= now)
      return "مزامنة معلّقة — انتهى قفلها وستُعاد تلقائياً";
    return started
      ? `جارٍ المزامنة الآن (بدأت ${ago(started.toISOString(), now)})`
      : "جارٍ المزامنة الآن…";
  }
  if (c.sync_status === "partial")
    return (
      "مزامنة جزئية" +
      (c.last_auto_sync_at ? "، آخر نجاح كامل " + ago(c.last_auto_sync_at, now) : "")
    );
  if (c.sync_status === "error")
    return `آخر مزامنة فشلت${c.sync_failures ? ` (${c.sync_failures} محاولات)` : ""} — ستُعاد تلقائياً`;
  const last = c.last_auto_sync_at ? `، آخر نجاح ${ago(c.last_auto_sync_at, now)}` : "";
  const stale =
    c.last_auto_sync_at &&
    now.getTime() - new Date(c.last_auto_sync_at).getTime() >
      Math.max(5, clampInterval(c.sync_interval_minutes) * 5) * 60_000;
  return `${stale ? "المزامنة متأخرة — " : ""}مزامنة تلقائية كل ${clampInterval(c.sync_interval_minutes)} دقيقة${last}`;
}
