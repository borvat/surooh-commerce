// Server-only automatic bol sync engine. One run per channel:
// retailer identity -> offers/stock export -> open orders -> status/log.
// Used by the in-app scheduler, the manual fallback button, and the
// /api/cron/bol-sync endpoint (external scheduler, SYNC_CRON_SECRET).
import { unshipped, isFbb, type BolOrderItem } from "./bol-order-items";
import { isSyncDue } from "./auto-sync";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export type SyncRunResult = {
  channelId: string;
  ok: boolean;
  skipped?: string;
  offersImported?: number;
  imagesImported?: number;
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
  if (ch.status === "paused" || !ch.active || ch.is_demo)
    return { channelId, ok: false, skipped: "account paused or inactive" };
  const chan = ch as typeof ch & {
    store_name?: string | null;
    sync_status?: string;
    sync_locked_until?: string | null;
    sync_failures?: number;
    sync_interval_minutes?: number;
  };
  const started = Date.now();
  const { data: run, error: lockError } = await supabaseAdmin.rpc(
    "claim_channel_sync" as never,
    { _channel_id: channelId, _trigger: trigger } as never,
  );
  if (lockError) return { channelId, ok: false, error: lockError.message };
  if (!run) return { channelId, ok: true, skipped: "already running or not due" };
  const finish = async (result: Record<string, unknown>) => {
    const { error } = await supabaseAdmin.rpc(
      "finish_channel_sync" as never,
      { _channel_id: channelId, _run_id: run, _result: result } as never,
    );
    if (error) throw new Error(error.message);
  };
  try {
    // Internal bol MCP (76 tools, inside this project — no external repo
    // or hosted gateway). Read-only during the build phase: write tools
    // are refused in src/lib/bol-mcp.ts before any network call, so this
    // sync can never write to bol. Sam 2026-12-20.
    const { pullBolMcpReadonly, callBolMcpTool } = await import("./bol-mcp.server");
    const token = await loadToken(channelId);
    type KnownOrder = {
      external_id: string;
      status: string;
      amount_cents: number | null;
      raw?: { orderItems?: BolOrderItem[] } | null;
    };
    const knownRows: KnownOrder[] = [];
    for (let start = 0; ; start += 500) {
      const { data, error } = await supabaseAdmin
        .from("bol_readonly_records" as never)
        .select("external_id,status,amount_cents,raw")
        .eq("channel_id", channelId)
        .eq("kind", "order")
        .order("external_id")
        .range(start, start + 499);
      if (error) throw new Error(error.message);
      knownRows.push(...((data ?? []) as KnownOrder[]));
      if ((data ?? []).length < 500) break;
    }
    const knownOrderAmounts = new Map<string, number>(
      knownRows.flatMap((r) =>
        r.amount_cents != null ? [[r.external_id, r.amount_cents] as const] : [],
      ),
    );
    // Stored detail items, so a sync skipping detail fetch never
    // overwrites priced raw with the bare list payload (best-sellers
    // lost their values/ranks that way, Sam 2026-12-20).
    const knownOrderItems = new Map<string, unknown[]>(
      knownRows
        .filter((r) => r.raw?.orderItems?.length)
        .map((r) => [r.external_id, r.raw!.orderItems!]),
    );
    const pull = await pullBolMcpReadonly(token, fetch, knownOrderAmounts, {
      full: trigger !== "auto" && trigger !== "cron",
      knownOrderItems,
      knownOpenIds: new Set(knownRows.filter((r) => r.status === "OPEN").map((r) => r.external_id)),
    });
    const readonlyErrors = [...pull.errors];

    // Shop identity (name/rating) via get_retailer_information.
    const info = pull.retailer as { displayName?: string } | null;
    if (info) {
      const { error: retailerError } = await supabaseAdmin.rpc("set_channel_retailer", {
        _channel_id: channelId,
        _info: info as never,
      });
      if (retailerError) readonlyErrors.push("retailer: " + retailerError.message);
      if (!chan.store_name && info.displayName)
        await supabaseAdmin
          .from("sales_channels")
          .update({ store_name: info.displayName } as never)
          .eq("id", channelId);
    }

    // Orders/shipments/returns/invoices -> bol_readonly_records (home and
    // orders page read these; order detail carries value + best-sellers).
    let readonlyImported = 0;
    // Small chunks: one upsert of ~700 raw-json records hit Postgres
    // statement timeout live and the whole batch (orders included)
    // was lost. 50-row chunks keep each statement fast; a failed chunk
    // is reported and the rest still land.
    for (let ci = 0; ci < pull.records.length; ci += 50) {
      const chunk = pull.records.slice(ci, ci + 50);
      const { data: upserted, error } = await supabaseAdmin
        .from("bol_readonly_records" as never)
        .upsert(
          chunk.map((r) => ({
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
      if (error) readonlyErrors.push(`bol_readonly_records: ${error.message}`);
      readonlyImported += upserted?.length ?? 0;
    }

    // Open orders -> order-import ledger (idempotent per order+EAN).
    let ordersImported = 0;
    const seller = chan.store_name ?? ch.retailer_name ?? ch.code;
    const orderLines = pull.records
      .filter((r) => r.kind === "order" && r.status === "OPEN")
      .flatMap((r) => {
        const items = (r.raw as { orderItems?: Record<string, unknown>[] }).orderItems ?? [];
        return items
          .filter((i) => !isFbb(i) && unshipped(i) > 0)
          .map((i) => ({
            organization_id: ch.organization_id,
            seller_account: seller,
            bol_order_id: r.externalId,
            ean:
              (i["product"] as { ean?: string } | undefined)?.ean ??
              (i["ean"] as string | undefined) ??
              null,
            quantity: unshipped(i),
            status: "review" as const,
            reason: `bol-mcp ${r.occurredAt ?? ""}`.trim(),
          }));
      })
      .filter((l) => l.ean);
    for (let ci = 0; ci < orderLines.length; ci += 100) {
      const { data: inserted, error } = await supabaseAdmin
        .from("bol_order_imports" as never)
        .upsert(orderLines.slice(ci, ci + 100) as never, {
          onConflict: "organization_id,seller_account,bol_order_id,ean",
          ignoreDuplicates: true,
        })
        .select("id");
      if (error) readonlyErrors.push(`orders: bol_order_imports: ${error.message}`);
      ordersImported += inserted?.length ?? 0;
    }

    // Products/stock/prices/photos via get_offer + get_product_assets,
    // oldest-refreshed first, a rotating batch each run (full catalogue
    // cycles every few minutes at the 1-minute interval), listings whose
    // product still has NO photo first so every image is pulled.
    // request_offer_export is a write tool and stays blocked read-only.
    // (Before 2026-12-20 this sent imageUrl:null always — photos never
    // arrived through auto-sync, and enriched_at=now() hid them from the
    // manual enrichment too. Sam caught the missing photos.)
    let offersImported = 0;
    let imagesImported = 0;
    const listingCols = "external_offer_id, external_ean, product_id, bol_product_id";
    const noPhotoIds: string[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page } = await supabaseAdmin
        .from("products")
        .select("id")
        .eq("organization_id", ch.organization_id)
        .is("image_url", null)
        .order("created_at", { ascending: true })
        .range(from, from + 999);
      noPhotoIds.push(...(page ?? []).map((r) => r.id));
      if (!page || page.length < 1000) break;
    }
    type ListingRow = {
      external_offer_id: string | null;
      external_ean: string | null;
      product_id: string | null;
      bol_product_id: string | null;
    };
    let listings: ListingRow[] = [];
    // bol already rate-limited this run: do not pile the offer/photo
    // phase on top; next minute retries with a clean budget.
    const rateLimited = pull.rateLimited || readonlyErrors.some((e) => e.includes("[429]"));
    if (rateLimited) readonlyErrors.push("offers phase skipped: bol 429 this run");
    if (!rateLimited && noPhotoIds.length) {
      const { data } = await supabaseAdmin
        .from("channel_listings")
        .select(listingCols)
        .eq("channel_id", channelId)
        .eq("active", true)
        .not("external_offer_id", "is", null)
        .in("product_id", noPhotoIds.slice(0, 500))
        .order("enriched_at", { ascending: true, nullsFirst: true })
        .limit(50);
      listings = (data ?? []) as ListingRow[];
    }
    if (!rateLimited && listings.length < 50) {
      const { data } = await supabaseAdmin
        .from("channel_listings")
        .select(listingCols)
        .eq("channel_id", channelId)
        .eq("active", true)
        .not("external_offer_id", "is", null)
        .order("enriched_at", { ascending: true, nullsFirst: true })
        .limit(50);
      const seen = new Set(listings.map((l) => l.external_offer_id));
      listings = [
        ...listings,
        ...((data ?? []) as ListingRow[]).filter((l) => !seen.has(l.external_offer_id)),
      ].slice(0, 50);
    }
    if (listings.length) {
      const { pickBolPrimaryImageUrl } = await import("./bol-mcp");
      const noPhoto = new Set(noPhotoIds);
      // One assets/product-ids call per EAN per run, shared across offers.
      const imageByEan = new Map<string, Promise<string | null>>();
      const bpidByEan = new Map<string, Promise<string | null>>();
      const fetchImage = (ean: string) => {
        if (!imageByEan.has(ean))
          imageByEan.set(
            ean,
            callBolMcpTool(token, "get_product_assets", { ean, usage: "PRIMARY" })
              .then((r) => pickBolPrimaryImageUrl(r))
              .catch((e) => {
                readonlyErrors.push(
                  `get_product_assets ${ean}: ${e instanceof Error ? e.message : String(e)}`,
                );
                return null;
              }),
          );
        return imageByEan.get(ean)!;
      };
      const fetchBpid = (ean: string) => {
        if (!bpidByEan.has(ean))
          bpidByEan.set(
            ean,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            callBolMcpTool<any>(token, "get_product_ids", { ean })
              .then((r) =>
                r?.bolProductId && /^\d+$/.test(String(r.bolProductId))
                  ? String(r.bolProductId)
                  : null,
              )
              .catch(() => null),
          );
        return bpidByEan.get(ean)!;
      };
      const payload: Record<string, unknown>[] = [];
      for (let i = 0; i < listings.length; i += 2) {
        if (Date.now() - started > 48000 || readonlyErrors.some((e) => e.includes("[429]"))) break;
        await Promise.all(
          listings.slice(i, i + 2).map(async (l) => {
            const offerId = l.external_offer_id!;
            try {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const o = await callBolMcpTool<any>(token, "get_offer", { offerId });
              const single =
                o.pricing?.bundlePrices?.find(
                  (b: { quantity?: number }) => (b.quantity ?? 1) === 1,
                ) ?? o.pricing?.bundlePrices?.[0];
              const countries = (o.store?.visible ?? [])
                .map((v: { countryCode?: string }) => v.countryCode)
                .filter(Boolean);
              const ean: string | null = o.ean ?? l.external_ean ?? null;
              const needsPhoto = !!l.product_id && noPhoto.has(l.product_id);
              const imageUrl = ean && needsPhoto ? await fetchImage(ean) : null;
              const bolProductId = ean && !l.bol_product_id ? await fetchBpid(ean) : null;
              if (imageUrl) imagesImported++;
              payload.push({
                offerId: o.offerId ?? offerId,
                title: o.store?.productTitle ?? null,
                unitPrice: typeof single?.unitPrice === "number" ? single.unitPrice : null,
                condition: o.condition?.name ?? null,
                stock: o.stock?.amount ?? null,
                correctedStock: o.stock?.correctedStock ?? null,
                forSale: o.onHoldByRetailer == null ? null : !o.onHoldByRetailer,
                countries: countries.length ? countries : null,
                imageUrl,
                bolProductId,
                force: false,
              });
            } catch (e) {
              readonlyErrors.push(
                `get_offer ${offerId}: ${e instanceof Error ? e.message : String(e)}`,
              );
            }
          }),
        );
      }
      for (let ci = 0; ci < payload.length; ci += 25) {
        const chunk = payload.slice(ci, ci + 25);
        const { error } = await supabaseAdmin.rpc("apply_bol_enrichment", {
          _channel_id: channelId,
          _rows: chunk as never,
        });
        if (error) readonlyErrors.push(`apply_bol_enrichment: ${error.message}`);
        else offersImported += chunk.length;
      }
    }

    const successful = pull.successful.filter(
      (name) =>
        !readonlyErrors.some(
          (error) => error.startsWith(name) || error.startsWith("bol_readonly_records"),
        ),
    );
    if (
      offersImported > 0 &&
      !readonlyErrors.some((e) => /get_offer|apply_bol_enrichment|offers:/.test(e))
    )
      successful.push("offers");
    const partial = readonlyErrors.length > 0;
    const message = partial ? readonlyErrors.join(" | ").slice(0, 500) : null;
    await finish({
      state: partial ? "partial" : "success",
      message,
      orders: ordersImported,
      offers: offersImported,
      successful,
    });
    return {
      channelId,
      ok: !partial,
      offersImported,
      imagesImported,
      ordersImported,
      readonlyImported,
      readonlyErrors,
      ...(message ? { error: message } : {}),
    };
  } catch (e) {
    const message = msg(e).slice(0, 500);
    try {
      await finish({ state: "error", message, successful: [] });
    } catch {
      return { channelId, ok: false, error: message + " — تعذّر تسجيل نتيجة المزامنة" };
    }
    return { channelId, ok: false, error: message };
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
  const { data: channels, error } = await q;
  if (error) throw new Error(error.message);
  const due = (channels ?? []).filter((c) => isSyncDue(c));
  const results: SyncRunResult[] = [];
  for (const c of due) results.push(await syncChannelNow(c.id, trigger));
  return results;
}
