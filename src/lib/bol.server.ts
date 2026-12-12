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
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(plain));
  return { ciphertext: b64(new Uint8Array(ct)), iv: b64(iv) };
}

export async function decryptSecret(ciphertext: string, iv: string) {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await key(), unb64(ciphertext));
  return new TextDecoder().decode(pt);
}

export async function bolToken(clientId: string, clientSecret: string): Promise<string> {
  const res = await fetch("https://login.bol.com/token?grant_type=client_credentials", {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`, Accept: "application/json" },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`bol.com login failed [${res.status}]: ${body.slice(0, 300)}`);
  const json = JSON.parse(body) as { access_token?: string };
  if (!json.access_token) throw new Error("bol.com login returned no token");
  return json.access_token;
}

async function call(token: string, path: string, init: RequestInit & { accept?: string } = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: init.accept ?? V10_JSON, ...(init.body ? { "Content-Type": V10_JSON } : {}) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`bol.com ${path.split("?")[0]} failed [${res.status}]: ${text.slice(0, 300)}`);
  return text;
}

export type BolOffer = {
  offerId: string; ean: string | null; reference: string | null; title: string | null;
  stock: number | null; correctedStock: number | null; fulfilmentMethod: "FBR" | "FBB";
  forSale: boolean | null; modifiedAt: string | null; countries: string[] | null;
};

export async function listBolOffers(token: string): Promise<BolOffer[]> {
  const result: BolOffer[] = [];
  const seen = new Set<string>();
  const cursors = new Set<string>();
  let cursor: string | null | undefined;
  do {
    const params = new URLSearchParams({ "page-size": "100" });
    if (cursor) params.set("cursor", cursor);
    const data = JSON.parse(await call(token, "/retailer/offers?" + params, { accept: OFFERS }));
    if (!Array.isArray(data?.offers) || !data.page || typeof data.page !== "object" || Array.isArray(data.page))
      throw new Error("Incomplete offers page");
    for (const raw of data.offers) {
      const row = mapOffer(raw);
      if (seen.has(row.offerId)) throw new Error("Duplicate offer in snapshot");
      seen.add(row.offerId);
      result.push(row);
    }
    cursor = data.page.nextCursor;
    if (cursor != null) {
      if (typeof cursor !== "string" || !cursor || cursors.has(cursor) || cursors.size >= 1000)
        throw new Error("Invalid offer cursor");
      cursors.add(cursor);
    }
  } while (cursor);
  if (!result.length) throw new Error("Empty snapshot requires manual verification");
  return result;
}

export type BolRetailer = {
  retailerId?: string | number;
  displayName?: string;
  registrationDate?: string;
  retailerRating?: { rating?: number | string } & Record<string, unknown>;
};

/** Shop identity of the connected account (name, retailer id, rating). */
export async function fetchRetailer(token: string): Promise<BolRetailer> {
  return JSON.parse(await call(token, "/retailer/retailers/current")) as BolRetailer;
}

export type OfferDetail = {
  offerId: string; ean: string | null; reference: string | null; title: string | null;
  unitPrice: number | null; stock: number | null; correctedStock: number | null;
  fulfilmentMethod: "FBR" | "FBB"; forSale: boolean | null; condition: string | null; countries: string[] | null;
};

type RawOffer = {
  offerId?: string; ean?: string; reference?: string; onHoldByRetailer?: boolean;
  pricing?: { bundlePrices?: { quantity?: number; unitPrice?: number }[] };
  stock?: { amount?: number; correctedStock?: number };
  fulfilment?: { method?: string };
  lastModifiedDateTime?: string;
  condition?: { category?: string };
  countryAvailabilities?: {countryCode: string; forSale: boolean}[];
};

function mapOffer(o: RawOffer): BolOffer & OfferDetail {
  const fm = o.fulfilment?.method;
  if (!o.offerId || !o.ean || (fm !== "FBB" && fm !== "FBR") || typeof o.onHoldByRetailer !== "boolean")
    throw new Error("Incomplete v11 offer");
  const markets = o.countryAvailabilities ?? [];
  if (!markets.every(m => m.countryCode && typeof m.forSale === "boolean")) throw new Error("Invalid markets");
  return {
    offerId: o.offerId, ean: o.ean, reference: o.reference ?? null, title: null,
    stock: o.stock?.amount ?? null, correctedStock: o.stock?.correctedStock ?? null,
    fulfilmentMethod: fm, modifiedAt: o.lastModifiedDateTime ?? null,
    unitPrice: o.pricing?.bundlePrices?.find(b => b.quantity === 1)?.unitPrice ?? null,
    condition: o.condition?.category ?? null,
    countries: markets.length ? markets.filter(m => m.forSale && !o.onHoldByRetailer).map(m => m.countryCode) : null,
    forSale: o.onHoldByRetailer ? false : markets.length ? markets.some(m => m.forSale) : null,
  };
}

/** v11 has no title. Catalog enrichment owns the title. */
export async function fetchOfferDetail(token: string, offerId: string): Promise<OfferDetail> {
  if (!/^[a-zA-Z0-9_-]+$/.test(offerId)) throw new Error("Invalid offer ID");
  const o = JSON.parse(await call(token, "/retailer/offers/" + encodeURIComponent(offerId), { accept: OFFERS }));
  if (o?.offerId !== offerId) throw new Error("Offer mismatch");
  return mapOffer(o);
}

/** Official bol.com product photo for an EAN, or null when bol has none. */
export async function fetchPrimaryImage(token: string, ean: string): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const json = JSON.parse(await call(token, `/retailer/products/${encodeURIComponent(ean)}/assets?usage=PRIMARY`)) as {
        assets?: { variants?: { size?: string; url?: string }[] }[];
      };
      const variants = json.assets?.flatMap((a) => a.variants ?? []) ?? [];
      const order = ["medium", "large", "small"];
      const best = order.map((s) => variants.find((v) => v.size === s)).find(Boolean) ?? variants[0];
      return best?.url ?? null;
    } catch (e) {
      // bol throttles bursts; back off and retry, otherwise give up quietly
      if (!/\[429\]|\[50\d\]/.test(String(e))) return null;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return null;
}

/** bol's webshop product ID (BPID), distinct from both EAN and offer ID. */
export async function fetchBolProductId(token: string, ean: string): Promise<string | null> {
  const result = JSON.parse(await call(token, `/retailer/products/${encodeURIComponent(ean)}/product-ids`)) as { bolProductId?: string };
  return result.bolProductId && /^\d+$/.test(result.bolProductId) ? result.bolProductId : null;
}

export type OfferChange = { reference?: string | undefined; forSale?: boolean | undefined; price?: number | undefined; stock?: number | undefined };

/** Global kill switch: bol.com is READ-ONLY until the owner explicitly enables writes in a later release. */
export const BOL_WRITE_ENABLED = false as boolean;
export function assertBolWritesEnabled() {
  if (!BOL_WRITE_ENABLED) throw new Error("وضع القراءة فقط — لا يُرسل أي تعديل إلى bol.com حالياً");
}

/** Send owner edits to bol.com. Blocked while BOL_WRITE_ENABLED is false. */
export async function updateOffer(token: string, offerId: string, ch: OfferChange) {
  assertBolWritesEnabled();
  const id = encodeURIComponent(offerId);
  const sent: string[] = [];
  if (ch.reference !== undefined || ch.forSale !== undefined) {
    const raw = JSON.parse(await call(token, `/retailer/offers/${id}`)) as {
      reference?: string; onHoldByRetailer?: boolean; unknownProductTitle?: string; fulfilment?: Record<string, unknown>;
    };
    const body: Record<string, unknown> = {
      reference: ch.reference ?? raw.reference ?? "",
      onHoldByRetailer: ch.forSale !== undefined ? !ch.forSale : !!raw.onHoldByRetailer,
      fulfilment: raw.fulfilment ?? { method: "FBR" },
    };
    if (raw.unknownProductTitle) body["unknownProductTitle"] = raw.unknownProductTitle;
    await call(token, `/retailer/offers/${id}`, { method: "PUT", body: JSON.stringify(body) });
    sent.push("offer");
  }
  if (ch.price !== undefined) {
    await call(token, `/retailer/offers/${id}/price`, { method: "PUT", body: JSON.stringify({ pricing: { bundlePrices: [{ quantity: 1, unitPrice: ch.price }] } }) });
    sent.push("price");
  }
  if (ch.stock !== undefined) {
    await call(token, `/retailer/offers/${id}/stock`, { method: "PUT", body: JSON.stringify({ amount: ch.stock, managedByRetailer: true }) });
    sent.push("stock");
  }
  return sent;
}

/** Colour / pieces per package / box contents from bol's catalog, or null when bol has no catalog entry. */
export async function fetchCatalogAttributes(token: string, ean: string): Promise<{ colour: string | null; pack: number | null; contents: string | null } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${API}/retailer/content/catalog-products/${encodeURIComponent(ean)}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: V10_JSON, "Accept-Language": "nl" },
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`[${res.status}]`);
      if (!res.ok) return null;
      const j = (await res.json()) as { attributes?: { id?: string; values?: { value?: string }[] }[] };
      const get = (...ids: string[]) => {
        for (const id of ids) { const v = j.attributes?.find((a) => a.id === id)?.values?.map((x) => x.value).filter(Boolean).join(", "); if (v && v !== "-") return v; }
        return null;
      };
      const packRaw = get("Number Pieces In Package", "Pack Quantity", "Number of Items");
      const pack = packRaw && /^\d+/.test(packRaw) ? parseInt(packRaw, 10) : null;
      return { colour: get("Colour", "Colour Group"), pack: pack && pack > 0 ? pack : null, contents: get("Whats In The Box") };
    } catch (e) {
      if (!/\[429\]|\[50\d\]/.test(String(e))) return null;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return null;
}
