// Server-only automatic bol sync engine. One run per channel:
// retailer identity -> offers/stock export -> open orders -> status/log.
// Used by the in-app scheduler, the manual fallback button, and the
// /api/cron/bol-sync endpoint (external scheduler, SYNC_CRON_SECRET).
import { isSyncDue, nextSyncAfterFailure, nextSyncAfterSuccess } from "./auto-sync";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type SyncRunResult = {
  channelId: string;
  ok: boolean;
  skipped?: string;
  offersImported?: number;
  ordersImported?: number;
  readonlyImported?: number;
  readonlyErrors?: string[];
  error?: string;
};

async function loadToken(channelId: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { decryptSecret, bolToken } = await import("./bol.server");
  const { data: cred } = await supabaseAdmin
    .from("channel_credentials")
    .select("*")
    .eq("channel_id", channelId)
    .maybeSingle();
  if (!cred) throw new Error("No bol.com login details saved for this account yet");
  return bolToken(cred.client_id, await decryptSecret(cred.secret_ciphertext, cred.secret_iv));
}

/** Sync one channel now (offers/stock + orders). Lock prevents overlap. */
export async function syncChannelNow(
  channelId: string,
  trigger: "auto" | "manual" | "cron" | "connect",
): Promise<SyncRunResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: ch } = await supabaseAdmin
    .from("sales_channels")
    .select("*")
    .eq("id", channelId)
    .maybeSingle();
  if (!ch) return { channelId, ok: false, error: "Account not found" };
  const chan = ch as typeof ch & {
    store_name?: string | null;
    sync_status?: string;
    sync_locked_until?: string | null;
    sync_failures?: number;
    sync_interval_minutes?: number;
  };
  const now = new Date();
  if (
    chan.sync_status === "running" &&
    chan.sync_locked_until &&
    new Date(chan.sync_locked_until) > now
  )
    return { channelId, ok: true, skipped: "already running" };

  const { data: run } = await supabaseAdmin
    .from("channel_sync_runs" as never)
    .insert({
      organization_id: ch.organization_id,
      channel_id: channelId,
      trigger,
      status: "running",
    } as never)
    .select("id")
    .single();
  await supabaseAdmin
    .from("sales_channels")
    .update({
      sync_status: "running",
      sync_locked_until: new Date(now.getTime() + 10 * 60_000).toISOString(),
    } as never)
    .eq("id", channelId);

  try {
    const {
      fetchRetailer,
      startOfferExport,
      checkProcess,
      downloadOfferExport,
      fetchOpenOrderLines,
      fetchBolReadonly,
    } = await import("./bol.server");
    const token = await loadToken(channelId);

    // Shop identity (name/rating) — also seeds store_name if still empty.
    const info = await fetchRetailer(token).catch(() => null);
    if (info) {
      await supabaseAdmin.rpc("set_channel_retailer", {
        _channel_id: channelId,
        _info: info as never,
      });
      if (!chan.store_name && info.displayName)
        await supabaseAdmin
          .from("sales_channels")
          .update({ store_name: info.displayName } as never)
          .eq("id", channelId);
    }

    // Offers + stock (full export, server-side polling).
    const processId = await startOfferExport(token);
    let offersImported = 0;
    for (let i = 0; i < 36; i++) {
      await sleep(5000);
      const ps = await checkProcess(token, processId);
      if (ps.status === "PENDING") continue;
      if (ps.status !== "SUCCESS" || !ps.entityId)
        throw new Error(`bol.com export failed: ${ps.errorMessage ?? ps.status}`);
      const offers = await downloadOfferExport(token, ps.entityId);
      const { data: res, error } = await supabaseAdmin.rpc("upsert_bol_offers", {
        _channel_id: channelId,
        _offers: offers as never,
        _full: true,
      });
      if (error) throw new Error(error.message);
      offersImported = (res as { imported?: number })?.imported ?? offers.length;
      break;
    }

    // Open orders -> order-import ledger (idempotent per order+EAN).
    let ordersImported = 0;
    const orderLines = await fetchOpenOrderLines(token).catch(() => []);
    if (orderLines.length) {
      const seller = chan.store_name ?? ch.retailer_name ?? ch.code;
      const { data: inserted } = await supabaseAdmin
        .from("bol_order_imports" as never)
        .upsert(
          orderLines.map((l) => ({
            organization_id: ch.organization_id,
            seller_account: seller,
            bol_order_id: l.orderId,
            ean: l.ean,
            quantity: l.quantity,
            status: "review" as const,
            reason: `auto-sync ${l.fulfilmentMethod ?? ""} ${l.orderDateTime ?? ""}`.trim(),
          })) as never,
          { onConflict: "organization_id,seller_account,bol_order_id,ean", ignoreDuplicates: true },
        )
        .select("id");
      ordersImported = inserted?.length ?? 0;
    }

    // Read-only bol pull: orders, shipments/labels, returns, invoices.
    // GET only — no order confirmation, no bol writes (Sam 2026-12-20).
    let readonlyImported = 0;
    const readonly = await fetchBolReadonly(token).catch((e) => ({
      records: [],
      errors: [String(e)],
    }));
    if (readonly.records.length) {
      const { data: upserted } = await supabaseAdmin
        .from("bol_readonly_records" as never)
        .upsert(
          readonly.records.map((r) => ({
            organization_id: ch.organization_id,
            channel_id: channelId,
            kind: r.kind,
            external_id: r.externalId,
            status: r.status,
            amount_cents: r.amountCents,
            occurred_at: r.occurredAt,
            raw: r.raw,
            synced_at: new Date().toISOString(),
          })) as never,
          { onConflict: "channel_id,kind,external_id" },
        )
        .select("id");
      readonlyImported = upserted?.length ?? 0;
    }

    const finished = new Date();
    await supabaseAdmin
      .from("sales_channels")
      .update({
        status: "connected",
        sync_status: "success",
        sync_error: null,
        sync_failures: 0,
        sync_locked_until: null,
        last_auto_sync_at: finished.toISOString(),
        last_sync_at: finished.toISOString(),
        last_order_sync_at: finished.toISOString(),
        last_sync_message: null,
        next_sync_at: nextSyncAfterSuccess(chan, finished).toISOString(),
      } as never)
      .eq("id", channelId);
    if (run)
      await supabaseAdmin
        .from("channel_sync_runs" as never)
        .update({
          status: "success",
          offers_imported: offersImported,
          orders_imported: ordersImported,
          finished_at: finished.toISOString(),
        } as never)
        .eq("id", (run as { id: string }).id);
    return {
      channelId,
      ok: true,
      offersImported,
      ordersImported,
      readonlyImported,
      readonlyErrors: readonly.errors,
    };
  } catch (e) {
    const failures = (chan.sync_failures ?? 0) + 1;
    const finished = new Date();
    await supabaseAdmin
      .from("sales_channels")
      .update({
        sync_status: "error",
        sync_error: msg(e).slice(0, 500),
        sync_failures: failures,
        sync_locked_until: null,
        last_sync_message: msg(e).slice(0, 500),
        next_sync_at: nextSyncAfterFailure(failures, finished).toISOString(),
      } as never)
      .eq("id", channelId);
    if (run)
      await supabaseAdmin
        .from("channel_sync_runs" as never)
        .update({
          status: "error",
          message: msg(e).slice(0, 500),
          finished_at: finished.toISOString(),
        } as never)
        .eq("id", (run as { id: string }).id);
    return { channelId, ok: false, error: msg(e) };
  }
}

/** Sync every connected channel that is due. Returns per-channel results. */
export async function runDueAutoSyncs(
  trigger: "auto" | "cron",
  orgId?: string,
): Promise<SyncRunResult[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let q = supabaseAdmin
    .from("sales_channels")
    .select("*")
    .eq("provider", "bol")
    .eq("status", "connected")
    .eq("auto_sync_enabled" as never, true);
  if (orgId) q = q.eq("organization_id", orgId);
  const { data: channels } = await q;
  const due = (channels ?? []).filter((c) => isSyncDue(c));
  const results: SyncRunResult[] = [];
  for (const c of due) results.push(await syncChannelNow(c.id, trigger));
  return results;
}
