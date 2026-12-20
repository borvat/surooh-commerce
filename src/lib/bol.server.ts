// Server-only: bol.com Retailer API + credential encryption. Never import from client code.
import { parseCsv } from "@/lib/csv";
import { bolOrderAmountCents } from "@/lib/bol-order-items";

const API = "https://api.bol.com";
const V10_JSON = "application/vnd.retailer.v10+json";
const V10_CSV = "application/vnd.retailer.v10+csv";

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

export async function bolToken(clientId: string, clientSecret: string): Promise<string> {
  const res = await fetch("https://login.bol.com/token?grant_type=client_credentials", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      Accept: "application/json",
    },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`bol.com login failed [${res.status}]`);
  const json = JSON.parse(body) as { access_token?: string };
  if (!json.access_token) throw new Error("bol.com login returned no token");
  return json.access_token;
}

async function call(token: string, path: string, init: RequestInit & { accept?: string } = {}) {
  // This release is read-only even on hosts with a legacy stock-test flag.
  if ((init.method ?? "GET") !== "GET") throw new Error("هذه النسخة للقراءة فقط من bol");
  const res = await fetch(`${API}${path}`, {
    signal: AbortSignal.timeout(20000),
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: init.accept ?? V10_JSON,
      ...(init.body ? { "Content-Type": V10_JSON } : {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`bol.com ${path} failed [${res.status}]`);
  return text;
}

type ProcessStatus = {
  processStatusId?: string | number;
  status?: string;
  entityId?: string;
  errorMessage?: string;
};

export async function startOfferExport(token: string) {
  const ps = JSON.parse(
    await call(token, "/retailer/offers/export", {
      method: "POST",
      body: JSON.stringify({ format: "CSV" }),
    }),
  ) as ProcessStatus;
  if (!ps.processStatusId) throw new Error("bol.com did not start the export");
  return String(ps.processStatusId);
}

export async function checkProcess(token: string, id: string) {
  return JSON.parse(
    await call(token, `/shared/process-status/${encodeURIComponent(id)}`),
  ) as ProcessStatus;
}

export type BolOffer = {
  offerId: string;
  ean: string | null;
  reference: string | null;
  title: string | null;
  stock: number | null;
  correctedStock: number | null;
  fulfilmentMethod: "FBR" | "FBB";
  forSale: boolean | null;
  modifiedAt: string | null;
  countries: string[] | null;
};

const pick = (r: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) {
    const hit = Object.keys(r).find((x) => x.toLowerCase() === k.toLowerCase());
    if (hit && r[hit] !== undefined && r[hit] !== "") return r[hit]!;
  }
  return null;
};
const int = (v: string | null) =>
  v == null || v === "" || isNaN(Number(v)) ? null : Math.trunc(Number(v));

export async function downloadOfferExport(token: string, reportId: string): Promise<BolOffer[]> {
  const csv = await call(token, `/retailer/offers/export/${encodeURIComponent(reportId)}`, {
    accept: V10_CSV,
  });
  return parseCsv(csv)
    .map((r) => {
      const onHold = pick(r, "onHoldByRetailer");
      const fm = (
        pick(r, "fulfilmentType", "fulfilmentMethod", "fulfillmentMethod") ?? "FBR"
      ).toUpperCase();
      return {
        offerId: pick(r, "offerId") ?? "",
        ean: pick(r, "ean"),
        reference: pick(r, "referenceCode", "reference"),
        title: pick(r, "unknownProductTitle", "title"),
        stock: int(pick(r, "stockAmount", "stock")),
        correctedStock: int(pick(r, "correctedStock")),
        fulfilmentMethod: fm === "FBB" || fm === "LVB" ? ("FBB" as const) : ("FBR" as const),
        forSale: onHold == null ? null : onHold.toLowerCase() !== "true",
        modifiedAt: pick(r, "mutationDateTime"),
        countries: null,
      };
    })
    .filter((o) => o.offerId);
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
  offerId: string;
  ean: string | null;
  reference: string | null;
  title: string | null;
  unitPrice: number | null;
  stock: number | null;
  correctedStock: number | null;
  fulfilmentMethod: "FBR" | "FBB";
  forSale: boolean | null;
  condition: string | null;
  countries: string[] | null;
};

type RawOffer = {
  offerId?: string;
  ean?: string;
  reference?: string;
  onHoldByRetailer?: boolean;
  pricing?: { bundlePrices?: { quantity?: number; unitPrice?: number }[] };
  stock?: { amount?: number; correctedStock?: number };
  fulfilment?: { method?: string };
  store?: { productTitle?: string; visible?: { countryCode?: string }[] };
  condition?: { name?: string };
};

/** Full offer record: real product title, selling price, stock, countries. */
export async function fetchOfferDetail(token: string, offerId: string): Promise<OfferDetail> {
  const o = JSON.parse(
    await call(token, `/retailer/offers/${encodeURIComponent(offerId)}`),
  ) as RawOffer;
  const single =
    o.pricing?.bundlePrices?.find((b) => (b.quantity ?? 1) === 1) ?? o.pricing?.bundlePrices?.[0];
  const fm = (o.fulfilment?.method ?? "FBR").toUpperCase();
  const countries = (o.store?.visible ?? [])
    .map((v) => v.countryCode)
    .filter((c): c is string => !!c);
  return {
    offerId: o.offerId ?? offerId,
    ean: o.ean ?? null,
    reference: o.reference ?? null,
    title: o.store?.productTitle ?? null,
    unitPrice: typeof single?.unitPrice === "number" ? single.unitPrice : null,
    stock: o.stock?.amount ?? null,
    correctedStock: o.stock?.correctedStock ?? null,
    fulfilmentMethod: fm === "FBB" || fm === "LVB" ? "FBB" : "FBR",
    forSale: o.onHoldByRetailer == null ? null : !o.onHoldByRetailer,
    condition: o.condition?.name ?? null,
    countries: countries.length ? countries : null,
  };
}

/** Official bol.com product photo for an EAN, or null when bol has none. */
export async function fetchPrimaryImage(token: string, ean: string): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const json = JSON.parse(
        await call(token, `/retailer/products/${encodeURIComponent(ean)}/assets?usage=PRIMARY`),
      ) as {
        assets?: { variants?: { size?: string; url?: string }[] }[];
      };
      const variants = json.assets?.flatMap((a) => a.variants ?? []) ?? [];
      const order = ["medium", "large", "small"];
      const best =
        order.map((s) => variants.find((v) => v.size === s)).find(Boolean) ?? variants[0];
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
  const result = JSON.parse(
    await call(token, `/retailer/products/${encodeURIComponent(ean)}/product-ids`),
  ) as { bolProductId?: string };
  return result.bolProductId && /^\d+$/.test(result.bolProductId) ? result.bolProductId : null;
}

export type OfferChange = {
  reference?: string | undefined;
  forSale?: boolean | undefined;
  price?: number | undefined;
  stock?: number | undefined;
};

/**
 * Env kill switch (Sam approved 2026-12-20, stock-only first):
 * writes run ONLY when BOL_WRITE_ENABLED=true in the server environment,
 * and ONLY stock changes are allowed. Price/reference/forSale stay blocked
 * in code until a later explicit approval. Unset/false = read-only.
 */
export function bolWritesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env["BOL_WRITE_ENABLED"] === "true";
}
export function assertBolWritesEnabled(ch?: OfferChange) {
  if (!bolWritesEnabled())
    throw new Error("وضع القراءة فقط — BOL_WRITE_ENABLED ليست true، لا يُرسل أي تعديل إلى bol.com");
  if (ch && (ch.price !== undefined || ch.reference !== undefined || ch.forSale !== undefined))
    throw new Error("كتابة bol مفعّلة للمخزون فقط — السعر والمرجع وحالة البيع ما زالت مقفلة");
  if (ch && ch.stock === undefined)
    throw new Error("كتابة bol مفعّلة للمخزون فقط — لا تغيير مخزون في الطلب");
}

/** Send a stock-only change to bol.com. Blocked unless env kill switch is true. */
export async function updateOffer(token: string, offerId: string, ch: OfferChange) {
  assertBolWritesEnabled(ch);
  const id = encodeURIComponent(offerId);
  await call(token, `/retailer/offers/${id}/stock`, {
    method: "PUT",
    body: JSON.stringify({ amount: ch.stock, managedByRetailer: true }),
  });
  return ["stock"];
}

/** Colour / pieces per package / box contents from bol's catalog, or null when bol has no catalog entry. */
export async function fetchCatalogAttributes(
  token: string,
  ean: string,
): Promise<{ colour: string | null; pack: number | null; contents: string | null } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(
        `${API}/retailer/content/catalog-products/${encodeURIComponent(ean)}`,
        {
          headers: { Authorization: `Bearer ${token}`, Accept: V10_JSON, "Accept-Language": "nl" },
        },
      );
      if (res.status === 429 || res.status >= 500) throw new Error(`[${res.status}]`);
      if (!res.ok) return null;
      const j = (await res.json()) as {
        attributes?: { id?: string; values?: { value?: string }[] }[];
      };
      const get = (...ids: string[]) => {
        for (const id of ids) {
          const v = j.attributes
            ?.find((a) => a.id === id)
            ?.values?.map((x) => x.value)
            .filter(Boolean)
            .join(", ");
          if (v && v !== "-") return v;
        }
        return null;
      };
      const packRaw = get("Number Pieces In Package", "Pack Quantity", "Number of Items");
      const pack = packRaw && /^\d+/.test(packRaw) ? parseInt(packRaw, 10) : null;
      return {
        colour: get("Colour", "Colour Group"),
        pack: pack && pack > 0 ? pack : null,
        contents: get("Whats In The Box"),
      };
    } catch (e) {
      if (!/\[429\]|\[50\d\]/.test(String(e))) return null;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return null;
}

export type BolOrderLine = {
  orderId: string;
  ean: string | null;
  quantity: number;
  fulfilmentMethod: string | null;
  orderDateTime: string | null;
};

/** Open orders (FBR + FBB), flattened to lines for the order-import ledger. */
export async function fetchOpenOrderLines(token: string, maxPages = 5): Promise<BolOrderLine[]> {
  const lines: BolOrderLine[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const j = JSON.parse(await call(token, `/retailer/orders?status=OPEN&page=${page}`)) as {
      orders?: {
        orderId?: string;
        orderPlacedDateTime?: string;
        orderItems?: {
          quantity?: number;
          fulfilmentMethod?: string;
          product?: { ean?: string };
        }[];
      }[];
    };
    const orders = j.orders ?? [];
    for (const o of orders) {
      for (const item of o.orderItems ?? []) {
        if (!o.orderId) continue;
        lines.push({
          orderId: o.orderId,
          ean: item.product?.ean ?? null,
          quantity: Math.max(1, Math.trunc(item.quantity ?? 1)),
          fulfilmentMethod: item.fulfilmentMethod ?? null,
          orderDateTime: o.orderPlacedDateTime ?? null,
        });
      }
    }
    if (orders.length < 50) break;
  }
  return lines;
}

export type BolReadonlyRecord = {
  kind: "order" | "shipment" | "return" | "invoice";
  externalId: string;
  status: string | null;
  amountCents: number | null;
  occurredAt: string | null;
  raw: Record<string, unknown>;
};

const cents = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) : null;

/**
 * Read-only bol pull (GET only): orders, shipments (labels/tracking),
 * returns, invoices. Each source is independent: a failing endpoint is
 * reported in `errors`, never fails the whole sync, and nothing is
 * written back to bol.
 */
export async function fetchBolReadonly(
  token: string,
): Promise<{ records: BolReadonlyRecord[]; errors: string[] }> {
  const records: BolReadonlyRecord[] = [];
  const errors: string[] = [];
  const get = async (path: string) => JSON.parse(await call(token, path)) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const sources: [string, () => Promise<void>][] = [
    [
      "orders",
      async () => {
        // The orders LIST payload has no unitPrice/title on items, so
        // amount_cents came out null and home sales showed 0 € while
        // orders existed. Fetch each order's DETAIL (GET only) and
        // compute amount from orderItems unitPrice×quantity (or bol
        // totalPrice). Most recent first, capped per sync; a failed
        // detail falls back to the list payload for that order.
        const listed: { o: any; status: string }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
        for (const status of ["OPEN", "SHIPPED"]) {
          for (let page = 1; page <= 5; page++) {
            const j = await get(`/retailer/orders?status=${status}&page=${page}`);
            const orders = (j.orders ?? []) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
            for (const o of orders) if (o.orderId) listed.push({ o, status });
            if (orders.length < 50) break;
          }
        }
        listed.sort((a, b) =>
          String(b.o.orderPlacedDateTime ?? "").localeCompare(
            String(a.o.orderPlacedDateTime ?? ""),
          ),
        );
        const DETAIL_CAP = 300;
        const detailed = new Map<string, any>(); // eslint-disable-line @typescript-eslint/no-explicit-any
        const needDetail = listed
          .filter(({ o }) => bolOrderAmountCents(o.orderItems) == null)
          .slice(0, DETAIL_CAP);
        for (let i = 0; i < needDetail.length; i += 4) {
          await Promise.all(
            needDetail.slice(i, i + 4).map(async ({ o }) => {
              try {
                detailed.set(
                  String(o.orderId),
                  await get(`/retailer/orders/${encodeURIComponent(String(o.orderId))}`),
                );
              } catch (e) {
                errors.push(
                  `order-detail ${o.orderId}: ${e instanceof Error ? e.message : String(e)}`,
                );
              }
            }),
          );
        }
        for (const { o, status } of listed) {
          const detail = detailed.get(String(o.orderId));
          const raw = detail?.orderItems?.length ? { ...o, ...detail } : o;
          records.push({
            kind: "order",
            externalId: String(o.orderId),
            status,
            amountCents: bolOrderAmountCents(raw.orderItems),
            occurredAt: raw.orderPlacedDateTime ?? o.orderPlacedDateTime ?? null,
            raw,
          });
        }
      },
    ],
    [
      "shipments",
      async () => {
        for (let page = 1; page <= 5; page++) {
          const j = await get(`/retailer/shipments?page=${page}`);
          const rows = (j.shipments ?? []) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
          for (const s of rows) {
            const id = s.shipmentId ?? s.id;
            if (id == null) continue;
            records.push({
              kind: "shipment",
              externalId: String(id),
              status: s.transport?.trackAndTrace ?? s.shipmentReference ?? null,
              amountCents: null,
              occurredAt: s.shipmentDateTime ?? null,
              raw: s,
            });
          }
          if (rows.length < 50) break;
        }
      },
    ],
    [
      "returns",
      async () => {
        for (let page = 1; page <= 5; page++) {
          const j = await get(`/retailer/returns?page=${page}`);
          const rows = (j.returns ?? []) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
          for (const r of rows) {
            const id = r.returnId ?? r.id;
            if (id == null) continue;
            records.push({
              kind: "return",
              externalId: String(id),
              status: r.handledResult ?? (r.handled ? "handled" : "open"),
              amountCents: null,
              occurredAt: r.registrationDateTime ?? null,
              raw: r,
            });
          }
          if (rows.length < 50) break;
        }
      },
    ],
    [
      "invoices",
      async () => {
        for (let page = 1; page <= 5; page++) {
          const j = await get(`/retailer/invoices?page=${page}`);
          const rows = (j.invoices ?? []) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
          for (const inv of rows) {
            const id = inv.invoiceId ?? inv.id;
            if (id == null) continue;
            records.push({
              kind: "invoice",
              externalId: String(id),
              status: inv.invoiceType ?? null,
              amountCents: cents(inv.invoiceAmount ?? inv.amount),
              occurredAt: inv.issueDate ?? inv.invoiceDate ?? null,
              raw: inv,
            });
          }
          if (rows.length < 50) break;
        }
      },
    ],
  ];
  for (const [name, run] of sources) {
    try {
      await run();
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { records, errors };
}
