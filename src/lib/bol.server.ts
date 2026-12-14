// Server-only: bol.com Retailer API + credential encryption. Never import from client code.

const API = "https://api.bol.com";
const V10_JSON = "application/vnd.retailer.v10+json";
const OFFERS = "application/vnd.retailer.v11+json";

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key() {
  const secret = process.env["BOL_CREDENTIALS_KEY"];
  if (!secret) throw new Error("Secure credential storage is not configured");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plain: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(),
    new TextEncoder().encode(plain),
  );
  return { ciphertext: b64(new Uint8Array(ct)), iv: b64(iv) };
}

export async function decryptSecret(ciphertext: string, iv: string) {
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(iv) },
    await key(),
    unb64(ciphertext),
  );
  return new TextDecoder().decode(pt);
}

/** Errors contain no upstream response body, credentials, token, or cursor. */
export class BolHttpError extends Error {
  constructor(
    public readonly status: number,
    operation: string,
    public readonly retryAfterSeconds = 0,
  ) {
    super(`bol.com ${operation} failed [${status}]`);
    this.name = "BolHttpError";
  }
}
export class BolNetworkError extends Error {
  constructor(operation: string) {
    super(`bol.com ${operation}: network error or timeout`);
    this.name = "BolNetworkError";
  }
}
export class BolIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BolIdentityError";
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

/** Bounded retries for safe reads and token retrieval only. Never retry a marketplace mutation. */
async function request(
  url: string,
  init: RequestInit,
  operation: string,
  retry = true,
): Promise<Response> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      if (!retry || attempt === 2) throw new BolNetworkError(operation);
      await sleep(250 * 2 ** attempt);
      continue;
    }
    if (response.ok) return response;
    const header = response.headers.get("Retry-After");
    const after =
      header === null
        ? 250 * 2 ** attempt
        : /^\d+$/.test(header)
          ? Number(header) * 1000
          : Math.max(0, Date.parse(header) - Date.now());
    if (
      !retry ||
      !RETRYABLE.has(response.status) ||
      attempt === 2 ||
      !Number.isFinite(after) ||
      after > 30_000
    )
      throw new BolHttpError(
        response.status,
        operation,
        Number.isFinite(after) ? Math.ceil(after / 1000) : 0,
      );
    await response.body?.cancel();
    await sleep(after);
  }
  throw new Error("Retry limit reached");
}

export async function bolToken(clientId: string, clientSecret: string): Promise<string> {
  const res = await request(
    "https://login.bol.com/token?grant_type=client_credentials",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
        Accept: "application/json",
      },
    },
    "login",
  );
  const json: unknown = await res.json();
  const token = object(json, "token")["access_token"];
  if (typeof token !== "string" || !token.trim())
    throw new Error("bol.com login returned no token");
  return token;
}

async function call(token: string, path: string, init: RequestInit & { accept?: string } = {}) {
  // Defence in depth: neither a caller nor a future flag change may write in this release.
  if ((init.method ?? "GET") !== "GET" || init.body != null)
    throw new Error("Bol integration is read-only");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", init.accept ?? V10_JSON);
  return (await request(`${API}${path}`, { ...init, headers }, path.split("?")[0]!)).text();
}

function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`Invalid ${field}`);
  return value as Record<string, unknown>;
}
function optionalObject(value: unknown, field: string) {
  return value == null ? null : object(value, field);
}
function text(value: unknown, field: string, max = 500): string | null {
  if (value == null) return null;
  if (typeof value !== "string" || value.length > max) throw new Error(`Invalid ${field}`);
  return value;
}
function quantity(value: unknown, field: string): number | null {
  if (value == null) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 2147483647)
    throw new Error(`Invalid ${field}`);
  return value;
}
function eanValue(value: unknown): string {
  if (typeof value !== "string" || !/^\d{8,14}$/.test(value)) throw new Error("Invalid EAN");
  return value;
}
function productId(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" || !/^\d{1,32}$/.test(value))
    throw new Error("Invalid bol product ID");
  return value;
}

export type BolOffer = {
  offerId: string;
  ean: string;
  reference: string | null;
  title: string | null;
  stock: number | null;
  correctedStock: number | null;
  managedByRetailer: boolean | null;
  fulfilmentMethod: "FBR" | "FBB";
  forSale: boolean | null;
  onHoldByRetailer: boolean;
  modifiedAt: string;
  countries: ("NL" | "BE")[] | null;
  countryAvailabilities: { countryCode: "NL" | "BE"; forSale: boolean }[] | null;
  unitPrice: number | null;
  bundlePrices: { quantity: number; unitPrice: number }[] | null;
  condition: string | null;
  conditionDetails: Record<string, unknown> | null;
  bolProductId: string | null;
};
export type OfferDetail = BolOffer;

export function mapOffer(value: unknown): BolOffer {
  const o = object(value, "offer");
  const offerId = o["offerId"];
  const fm = object(o["fulfilment"], "fulfilment")["method"];
  if (
    typeof offerId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(offerId) ||
    (fm !== "FBB" && fm !== "FBR") ||
    typeof o["onHoldByRetailer"] !== "boolean"
  )
    throw new Error("Incomplete v11 offer");
  const modifiedAt = text(o["lastModifiedDateTime"], "lastModifiedDateTime", 80);
  if (
    !modifiedAt ||
    !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(modifiedAt) ||
    !Number.isFinite(Date.parse(modifiedAt))
  )
    throw new Error("Invalid lastModifiedDateTime");
  const stock = optionalObject(o["stock"], "stock");
  const managed = stock?.["managedByRetailer"];
  if (managed != null && typeof managed !== "boolean") throw new Error("Invalid managedByRetailer");
  const rawMarkets = o["countryAvailabilities"];
  const countries =
    rawMarkets == null
      ? null
      : (() => {
          if (!Array.isArray(rawMarkets)) throw new Error("Invalid markets");
          const seen = new Set<string>();
          return rawMarkets.map((raw): { countryCode: "NL" | "BE"; forSale: boolean } => {
            const m = object(raw, "market");
            const code = m["countryCode"];
            if (
              (code !== "NL" && code !== "BE") ||
              typeof m["forSale"] !== "boolean" ||
              seen.has(code)
            )
              throw new Error("Invalid markets");
            seen.add(code);
            return { countryCode: code, forSale: m["forSale"] };
          });
        })();
  const rawPrices = optionalObject(o["pricing"], "pricing")?.["bundlePrices"];
  const prices =
    rawPrices == null
      ? null
      : (() => {
          if (!Array.isArray(rawPrices)) throw new Error("Invalid pricing");
          const seen = new Set<number>();
          return rawPrices.map((raw) => {
            const b = object(raw, "bundle price");
            const n = quantity(b["quantity"], "price quantity"),
              price = b["unitPrice"];
            if (
              n === null ||
              n < 1 ||
              seen.has(n) ||
              typeof price !== "number" ||
              !Number.isFinite(price) ||
              price <= 0 ||
              price > 9999999999.99 ||
              Math.abs(price * 100 - Math.round(price * 100)) > 0.0001
            )
              throw new Error("Invalid bundle price");
            seen.add(n);
            return { quantity: n, unitPrice: price };
          });
        })();
  const condition = optionalObject(o["condition"], "condition");
  const category = text(condition?.["category"], "condition category", 40);
  if (category !== null && !["NEW", "SECONDHAND", "REFURBISHED"].includes(category))
    throw new Error("Invalid condition category");
  return {
    offerId,
    ean: eanValue(o["ean"]),
    reference: text(o["reference"], "reference", 100),
    title: text(o["unknownProductTitle"], "unknownProductTitle"),
    stock: quantity(stock?.["amount"], "stock amount"),
    correctedStock: quantity(stock?.["correctedStock"], "correctedStock"),
    managedByRetailer: managed ?? null,
    fulfilmentMethod: fm,
    modifiedAt,
    unitPrice: prices?.find((b) => b.quantity === 1)?.unitPrice ?? null,
    bundlePrices: prices,
    condition: category,
    conditionDetails: condition,
    bolProductId: productId(optionalObject(o["product"], "product")?.["bolProductId"]),
    onHoldByRetailer: o["onHoldByRetailer"],
    countries: countries?.map((m) => m.countryCode) ?? null,
    countryAvailabilities: countries,
    forSale: o["onHoldByRetailer"]
      ? false
      : countries?.length
        ? countries.some((m) => m.forSale)
        : null,
  };
}

/** Only returns after the documented terminal cursor. Empty is never silently destructive. */
export async function listBolOffers(token: string): Promise<BolOffer[]> {
  const result: BolOffer[] = [],
    seen = new Set<string>(),
    cursors = new Set<string>();
  let cursor: string | null = null;
  for (let pageNo = 0; pageNo < 1000; pageNo++) {
    const params = new URLSearchParams({ "page-size": "100" });
    if (cursor) params.set("cursor", cursor);
    const data = object(
      JSON.parse(await call(token, "/retailer/offers?" + params, { accept: OFFERS })),
      "offers page",
    );
    const page = object(data["page"], "page metadata");
    const rows = data["offers"],
      next = page["nextCursor"];
    if (
      !Array.isArray(rows) ||
      rows.length > 100 ||
      page["pageSize"] !== 100 ||
      !Object.hasOwn(page, "nextCursor") ||
      (next !== null &&
        (typeof next !== "string" || !next.trim() || cursors.has(next) || rows.length === 0))
    )
      throw new Error("Incomplete or invalid offers page");
    for (const raw of rows) {
      const row = mapOffer(raw);
      if (seen.has(row.offerId)) throw new Error("Duplicate offer in snapshot");
      seen.add(row.offerId);
      result.push(row);
    }
    if (next === null) return result;
    cursor = next;
    cursors.add(next);
  }
  throw new Error("Offer page limit exceeded");
}

export type BolRetailer = {
  retailerId: string;
  displayName?: string;
  registrationDate?: string;
  retailerRating?: { rating?: number | string } & Record<string, unknown>;
};

/** Verify an actual merchant ID; no fallback to an EAN or display name. */
export async function fetchRetailer(token: string): Promise<BolRetailer> {
  const j = object(JSON.parse(await call(token, "/retailer/retailers/current")), "retailer");
  const raw = j["retailerId"];
  const id = typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0 ? String(raw) : raw;
  if (typeof id !== "string" || !/^\d{1,32}$/.test(id) || /^0+$/.test(id))
    throw new BolIdentityError("Bol retailer identity unavailable");
  return { ...j, retailerId: id } as BolRetailer;
}

/** Refresh at most once after a 401, and verify retailer identity on every token. */
export async function withVerifiedBolRead<T>(
  clientId: string,
  secret: string,
  expectedRetailer: string,
  read: (token: string, info: BolRetailer) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const token = await bolToken(clientId, secret);
      const info = await fetchRetailer(token);
      if (info.retailerId !== expectedRetailer)
        throw new BolIdentityError("Bol retailer identity mismatch; import cancelled");
      return await read(token, info);
    } catch (e) {
      if (!(e instanceof BolHttpError) || e.status !== 401 || attempt !== 0) throw e;
    }
  }
  throw new Error("Unable to refresh Bol connection");
}

export async function fetchOfferDetail(token: string, offerId: string): Promise<OfferDetail> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(offerId)) throw new Error("Invalid offer ID");
  const o = mapOffer(
    JSON.parse(
      await call(token, "/retailer/offers/" + encodeURIComponent(offerId), { accept: OFFERS }),
    ),
  );
  if (o.offerId !== offerId) throw new Error("Offer mismatch");
  return o;
}

export type FbbInventory = {
  bsku: string;
  ean: string;
  regularStock: number;
  gradedStock: number;
  title: string | null;
};
export async function listFbbInventory(token: string): Promise<FbbInventory[]> {
  const result: FbbInventory[] = [],
    seen = new Set<string>();
  for (let page = 1; page <= 2000; page++) {
    const j = object(
      JSON.parse(await call(token, `/retailer/inventory?page=${page}`)),
      "inventory response",
    );
    const rows = j["inventory"];
    if (!Array.isArray(rows) || rows.length > 50) throw new Error("Invalid FBB inventory page");
    for (const raw of rows) {
      const r = object(raw, "inventory row");
      const bsku = text(r["bsku"], "bsku", 64),
        regularStock = quantity(r["regularStock"], "regularStock"),
        gradedStock = quantity(r["gradedStock"], "gradedStock");
      if (!bsku || regularStock === null || gradedStock === null || seen.has(bsku))
        throw new Error("Incomplete or duplicate FBB inventory");
      seen.add(bsku);
      result.push({
        bsku,
        ean: eanValue(r["ean"]),
        regularStock,
        gradedStock,
        title: text(r["title"], "inventory title"),
      });
    }
    if (rows.length < 50) return result;
  }
  throw new Error("FBB inventory page limit exceeded");
}

/** A 404 is absence; malformed responses, auth and rate errors stay failures. */
async function optionalRead(token: string, path: string, headers?: HeadersInit) {
  try {
    return JSON.parse(await call(token, path, headers ? { headers } : {})) as unknown;
  } catch (e) {
    if (e instanceof BolHttpError && e.status === 404) return null;
    throw e;
  }
}

export async function fetchPrimaryImage(token: string, ean: string): Promise<string | null> {
  const raw = await optionalRead(token, `/retailer/products/${eanValue(ean)}/assets?usage=PRIMARY`);
  if (raw === null) return null;
  const j = object(raw, "assets response"),
    assets = j["assets"];
  if (!Array.isArray(assets)) throw new Error("Invalid product assets");
  const variants = assets.flatMap((a) => {
    const v = object(a, "asset")["variants"];
    if (!Array.isArray(v)) throw new Error("Invalid asset variants");
    return v.map((x) => object(x, "variant"));
  });
  const valid = variants.filter(
    (v) => typeof v["url"] === "string" && /^https:\/\//.test(v["url"]),
  );
  const best =
    ["medium", "large", "small"].map((s) => valid.find((v) => v["size"] === s)).find(Boolean) ??
    valid[0];
  return best ? (best["url"] as string) : null;
}

export async function fetchBolProductId(token: string, ean: string): Promise<string | null> {
  const raw = await optionalRead(token, `/retailer/products/${eanValue(ean)}/product-ids`);
  return raw === null ? null : productId(object(raw, "product IDs")["bolProductId"]);
}

export type OfferChange = {
  reference?: string | undefined;
  forSale?: boolean | undefined;
  price?: number | undefined;
  stock?: number | undefined;
};
export const BOL_WRITE_ENABLED = false as boolean;
export function assertBolWritesEnabled() {
  if (!BOL_WRITE_ENABLED) throw new Error("وضع القراءة فقط — لا يُرسل أي تعديل إلى bol.com حالياً");
}

/** No legacy v10 mutation code can be re-enabled by toggling a flag. */
export async function updateOffer(
  _token: string,
  _offerId: string,
  _ch: OfferChange,
): Promise<string[]> {
  assertBolWritesEnabled();
  throw new Error("Marketplace writes require a separately approved implementation");
}

export type CatalogAttributes = {
  title: string | null;
  colour: string | null;
  pack: number | null;
  contents: string | null;
};
export async function fetchCatalogAttributes(
  token: string,
  ean: string,
): Promise<CatalogAttributes | null> {
  const raw = await optionalRead(token, `/retailer/content/catalog-products/${eanValue(ean)}`, {
    "Accept-Language": "nl",
  });
  if (raw === null) return null;
  const rows = object(raw, "catalog response")["products"];
  if (!Array.isArray(rows) || rows.length > 1) throw new Error("Invalid catalog response");
  if (!rows.length) return null;
  const attrs = object(rows[0], "catalog product")["attributes"];
  if (!Array.isArray(attrs)) throw new Error("Invalid catalog attributes");
  const get = (...ids: string[]) => {
    for (const id of ids) {
      const a = attrs.map((x) => object(x, "attribute")).find((x) => x["id"] === id);
      if (!a) continue;
      if (!Array.isArray(a["values"])) throw new Error("Invalid attribute values");
      const v = a["values"]
        .map((x) => text(object(x, "value")["value"], "attribute value", 10000))
        .filter(Boolean)
        .join(", ")
        .trim();
      if (v && v !== "-") return v;
    }
    return null;
  };
  const packRaw = get("Number Pieces In Package", "Pack Quantity", "Number of Items");
  const pack = packRaw && /^\d{1,5}$/.test(packRaw) ? Number(packRaw) : null;
  return {
    title: get("Title")?.slice(0, 500) ?? null,
    colour: get("Colour", "Colour Group"),
    pack: pack && pack > 0 ? pack : null,
    contents: get("Whats In The Box")?.slice(0, 300) ?? null,
  };
}
