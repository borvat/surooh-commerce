import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { BolRetailer } from "./bol.server";
import {
  runSyncStep,
  isGlobalReadFailure,
  type SyncClaim,
  type ClaimedStep,
  type SyncState,
} from "./sync-engine";

type Ctx = { userId: string; supabase: SupabaseClient<Database> };
const channelInput = z.object({ channelId: z.string().uuid() });
type Channel = Pick<
  Database["public"]["Tables"]["sales_channels"]["Row"],
  "id" | "organization_id" | "retailer_id" | "provider" | "active" | "status" | "is_demo" | "code"
>;

async function requireChannel(
  ctx: Ctx,
  channelId: string,
  admin: boolean,
  allowInactive = false,
): Promise<Channel> {
  const { data: ch, error } = await ctx.supabase
    .from("sales_channels")
    .select("id, organization_id, retailer_id, provider, active, status, is_demo, code")
    .eq("id", channelId)
    .maybeSingle();
  if (error || !ch || ch.provider !== "bol" || (!ch.active && !allowInactive))
    throw new Error("Bol account not found");
  if (admin) {
    const { data: ok, error: roleError } = await ctx.supabase.rpc("has_org_role", {
      _org: ch.organization_id,
      _roles: ["admin"],
    });
    if (roleError || !ok) throw new Error("Only company admins can manage bol.com accounts");
  }
  return ch;
}

async function credential(ch: Channel) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("channel_credentials")
    .select("*")
    .eq("channel_id", ch.id)
    .eq("organization_id", ch.organization_id)
    .maybeSingle();
  if (error) throw new Error("Unable to read secure account connection");
  return data;
}

/** New SQL RPCs are restricted to service_role. The actor is the verified JWT subject. */
type ServiceRpc =
  | "bol_store_connection"
  | "bol_apply_demo"
  | "sync_enqueue"
  | "sync_claim"
  | "sync_commit_snapshot"
  | "sync_catalog_rows"
  | "sync_commit_catalog"
  | "sync_fail"
  | "sync_confirm_empty"
  | "sync_cancel";
async function serviceRpc<T>(
  name: ServiceRpc,
  ctx: Ctx,
  channel: Channel,
  args: Record<string, unknown>,
): Promise<T> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc(
    name as never,
    { ...args, _actor: ctx.userId, _channel: channel.id } as never,
  );
  if (error) throw new Error(error.message);
  return data as T;
}

async function connection(ctx: Ctx, channelId: string) {
  const ch = await requireChannel(ctx, channelId, true);
  const cr = await credential(ch);
  if (
    !cr ||
    cr.status !== "verified" ||
    ch.status !== "connected" ||
    ch.is_demo ||
    !cr.bound_retailer_id ||
    cr.bound_retailer_id !== ch.retailer_id
  )
    throw new Error("Verify and bind this Bol account before importing");
  return { ch, cr, retailer: cr.bound_retailer_id, version: cr.credential_version };
}
type Connection = Awaited<ReturnType<typeof connection>>;

async function verifiedRead<T>(
  c: Connection,
  read: (token: string, info: BolRetailer) => Promise<T>,
): Promise<T> {
  const { decryptSecret, withVerifiedBolRead } = await import("./bol.server");
  return withVerifiedBolRead(
    c.cr.client_id,
    await decryptSecret(c.cr.secret_ciphertext, c.cr.secret_iv),
    c.retailer,
    read,
  );
}
const msg = (e: unknown) => (e instanceof Error ? e.message : "Unknown Bol error").slice(0, 200);

export const saveBolCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    channelInput
      .extend({
        clientId: z.string().trim().min(8).max(200),
        clientSecret: z.string().trim().min(8).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ch = await requireChannel(context, data.channelId, true);
    const old = await credential(ch);
    const { encryptSecret, bolToken, fetchRetailer } = await import("./bol.server");
    try {
      // Verify first: a rejected credential change must leave the previous connection intact.
      const info = await fetchRetailer(await bolToken(data.clientId, data.clientSecret));
      if (
        (ch.retailer_id && ch.retailer_id !== info.retailerId) ||
        (old?.bound_retailer_id && old.bound_retailer_id !== info.retailerId)
      )
        throw new Error("Different Bol retailer; use a separate account");
      const enc = await encryptSecret(data.clientSecret);
      await serviceRpc<string>("bol_store_connection", context, ch, {
        _expected_version: old?.credential_version ?? null,
        _info: info,
        _client_id: data.clientId,
        _ciphertext: enc.ciphertext,
        _iv: enc.iv,
      });
      return { ok: true as const };
    } catch (e) {
      return { ok: false as const, error: msg(e) };
    }
  });

export type ImportSummary = {
  imported: number;
  new_products: number;
  needs_review: number;
  bundles: number;
  deactivated?: number;
  fbb_items?: number;
};

// A request can be interrupted without losing its committed step or retry state.
const jobInput = channelInput.extend({ jobId: z.string().uuid() });

async function pinnedConnection(context: Ctx, channelId: string, claim: ClaimedStep) {
  const c = await connection(context, channelId);
  if (c.version !== claim.version || c.retailer !== claim.retailer)
    throw new Error("Job connection changed");
  return c;
}
async function readSnapshot(c: Connection) {
  const { listBolOffers, listFbbInventory, BolHttpError } = await import("./bol.server");
  return verifiedRead(c, async (token, info) => {
    const offers = await listBolOffers(token);
    let inventory;
    try {
      inventory = await listFbbInventory(token);
    } catch (e) {
      if (
        !(e instanceof BolHttpError) ||
        e.status !== 403 ||
        offers.some((o) => o.fulfilmentMethod === "FBB")
      )
        throw e;
      inventory = null;
    }
    return { offers, inventory, info };
  });
}

export const enqueueBolSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    channelInput
      .extend({ requestId: z.string().uuid(), force: z.boolean().default(false) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ch = await requireChannel(context, data.channelId, true);
    return serviceRpc<string>("sync_enqueue", context, ch, {
      _request: data.requestId,
      _force: data.force,
    });
  });

export const advanceBolSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => jobInput.parse(d))
  .handler(async ({ data, context }) => {
    const ch = await requireChannel(context, data.channelId, true);
    const job = { _job: data.jobId };
    const fenced = (claim: ClaimedStep) => ({ ...job, _lease: claim.lease });
    return runSyncStep({
      claim: () => serviceRpc<SyncClaim>("sync_claim", context, ch, job),
      readSnapshot: async (claim) => readSnapshot(await pinnedConnection(context, ch.id, claim)),
      commitSnapshot: (claim, result) =>
        serviceRpc<SyncState>("sync_commit_snapshot", context, ch, {
          ...fenced(claim),
          _info: result.info,
          _offers: result.offers,
          _inventory: result.inventory,
        }),
      readCatalog: async (claim) => {
        const c = await pinnedConnection(context, ch.id, claim);
        const rows = await serviceRpc<CatalogReadRow[]>(
          "sync_catalog_rows",
          context,
          ch,
          fenced(claim),
        );
        return readCatalogBatch(c, rows, claim.force);
      },
      commitCatalog: (claim, rows) =>
        serviceRpc<SyncState>("sync_commit_catalog", context, ch, {
          ...fenced(claim),
          _rows: rows,
        }),
      fail: (claim, failure) =>
        serviceRpc<SyncState>("sync_fail", context, ch, {
          ...fenced(claim),
          _code: failure.code,
          _retry_after: failure.retryAfterSeconds,
        }),
    });
  });

export const confirmEmptySync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => jobInput.parse(d))
  .handler(async ({ data, context }) => {
    const ch = await requireChannel(context, data.channelId, true);
    await serviceRpc("sync_confirm_empty", context, ch, { _job: data.jobId });
    return { ok: true };
  });

export const cancelBolSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => jobInput.parse(d))
  .handler(async ({ data, context }) => {
    const ch = await requireChannel(context, data.channelId, true, true);
    await serviceRpc("sync_cancel", context, ch, { _job: data.jobId });
    return { ok: true };
  });

/** Cached public product ID is readable by members. Only verified admins can use a remote token. */
export const getBolProductPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ listingId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: listing, error } = await context.supabase
      .from("channel_listings")
      .select("id, channel_id, organization_id, external_ean, bol_product_id")
      .eq("id", data.listingId)
      .maybeSingle();
    if (error || !listing) throw new Error("لم نجد هذا العرض في حسابك");
    const ch = await requireChannel(context, listing.channel_id, false);
    if (listing.organization_id !== ch.organization_id) throw new Error("Account mismatch");
    if (listing.bol_product_id) return { productId: listing.bol_product_id };
    if (!listing.external_ean || !/^\d{8,14}$/.test(listing.external_ean))
      return { productId: null };
    const ean = listing.external_ean;
    const c = await connection(context, ch.id);
    const { fetchBolProductId } = await import("./bol.server");
    return { productId: await verifiedRead(c, (token) => fetchBolProductId(token, ean)) };
  });

async function pooled<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

type CatalogReadRow = {
  id: string;
  external_ean: string;
  bol_product_id: string | null;
  last_synced_at: string;
};

/** Read only the pinned, database-selected batch; no browser-provided cursor or payload. */
async function readCatalogBatch(c: Connection, rows: CatalogReadRow[], force: boolean) {
  if (!rows.length) return [];
  const { fetchPrimaryImage, fetchBolProductId, fetchCatalogAttributes } =
    await import("./bol.server");
  return verifiedRead(c, async (token) => {
    const cached = new Map<
      string,
      Promise<{
        title: string | null;
        colour: string | null;
        pack: number | null;
        contents: string | null;
        imageUrl: string | null;
      }>
    >();
    return pooled(rows, 3, async (r) => {
      const ean = r.external_ean;
      const base = { id: r.id, ean, snapshotAt: r.last_synced_at, force };
      try {
        let p = cached.get(ean);
        if (!p) {
          p = Promise.all([fetchCatalogAttributes(token, ean), fetchPrimaryImage(token, ean)]).then(
            ([a, imageUrl]) => ({
              title: a?.title ?? null,
              colour: a?.colour ?? null,
              pack: a?.pack ?? null,
              contents: a?.contents ?? null,
              imageUrl,
            }),
          );
          cached.set(ean, p);
        }
        const a = await p;
        const bolProductId = r.bol_product_id ?? (await fetchBolProductId(token, ean));
        return { ...base, ...a, bolProductId, ok: true };
      } catch (e) {
        // A global failure retries the *same* batch; a bad per-product response is visible as partial.
        // 401 is rethrown so the verified-read adapter can refresh the token and repeat the batch.
        if (isGlobalReadFailure(e)) throw e;
        return { ...base, ok: false };
      }
    });
  });
}

const DEMO: Record<
  string,
  {
    offerId: string;
    ean: string;
    title: string;
    reference: string;
    stock: number;
    fm: "FBR" | "FBB";
  }[]
> = {
  "CH-1": [
    {
      offerId: "DEMO1-GAS1",
      ean: "8712345000011",
      title: "Gas Bottle",
      reference: "GAS-1",
      stock: 0,
      fm: "FBR",
    },
    {
      offerId: "DEMO1-GAS4",
      ean: "8712345000042",
      title: "4 Gas Bottles",
      reference: "GAS-4",
      stock: 0,
      fm: "FBR",
    },
    {
      offerId: "DEMO1-GAS10",
      ean: "8712345000103",
      title: "10 Gas Bottles",
      reference: "GAS-10",
      stock: 0,
      fm: "FBR",
    },
    {
      offerId: "DEMO1-G4B1",
      ean: "8712345000417",
      title: "4 Gas + Burner",
      reference: "GAS4-BURNER1",
      stock: 0,
      fm: "FBR",
    },
    {
      offerId: "DEMO1-G6S1",
      ean: "8712345000615",
      title: "6 Gas + Stove",
      reference: "GAS6-STOVE1",
      stock: 0,
      fm: "FBR",
    },
    {
      offerId: "DEMO1-BURN",
      ean: "8712345000509",
      title: "Burner",
      reference: "BURNER-1",
      stock: 0,
      fm: "FBR",
    },
    {
      offerId: "DEMO1-STOV",
      ean: "8712345000608",
      title: "Stove",
      reference: "STOVE-1",
      stock: 0,
      fm: "FBR",
    },
  ],
  "CH-2": [
    {
      offerId: "DEMO2-GAS10",
      ean: "8712345000103",
      title: "10 Gas Bottles",
      reference: "Q2-GAS10",
      stock: 0,
      fm: "FBR",
    },
    {
      offerId: "DEMO2-GAS10-LVB",
      ean: "8712345000103",
      title: "10 Gas Bottles (LVB)",
      reference: "Q2-GAS10-LVB",
      stock: 40,
      fm: "FBB",
    },
    {
      offerId: "DEMO2-G4B1",
      ean: "8712345000417",
      title: "4 Gas + Burner",
      reference: "Q2-G4B1",
      stock: 0,
      fm: "FBR",
    },
    {
      offerId: "DEMO2-NEW",
      ean: "8712345000998",
      title: "Gas Hose 1.5m",
      reference: "Q2-HOSE",
      stock: 0,
      fm: "FBR",
    },
  ],
};

export const importDemoOffers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => channelInput.parse(d))
  .handler(async ({ data, context }) => {
    const ch = await requireChannel(context, data.channelId, true);
    if (ch.retailer_id || ch.status === "connected" || (await credential(ch)))
      throw new Error("Demo data cannot be imported into a real account");
    const list = DEMO[ch.code] ?? DEMO["CH-1"]!;
    const offers = list.map((o) => ({
      offerId: o.offerId,
      ean: o.ean,
      title: o.title,
      reference: o.reference,
      stock: o.stock,
      fulfilmentMethod: o.fm,
      forSale: true,
      demo: true,
      countries: ["NL", "BE"],
    }));
    return serviceRpc<ImportSummary>("bol_apply_demo", context, ch, { _offers: offers });
  });

/** Kept for compatibility only. There is no write implementation in this release. */
export const updateBolOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        listingId: z.string().uuid(),
        reference: z.string().optional(),
        forSale: z.boolean().optional(),
        price: z.number().optional(),
        stock: z.number().optional(),
      })
      .parse(d),
  )
  .handler(async () => {
    const { assertBolWritesEnabled } = await import("./bol.server");
    assertBolWritesEnabled();
    throw new Error("Marketplace writes require a separately approved implementation");
  });
