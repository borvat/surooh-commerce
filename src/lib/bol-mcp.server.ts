// Server-only internal bol MCP client. The MCP lives inside this project
// (src/lib/bol-mcp.ts registry + this executor): no external repository,
// branch, or hosted gateway. Read-only during the build phase — every call
// passes buildBolMcpRequest, which refuses write/unknown tools before any
// network traffic. Credentials are the channel's own encrypted bol login,
// decrypted server-side exactly like the rest of the platform.
import { buildBolMcpRequest } from "./bol-mcp";
import {
  bolOrderAmountCents,
  groupOrderPages,
  mergeOrderItems,
  orderState,
  orderObservation,
  type ListedOrder,
  type OrderListStatus,
  type BolOrderItem,
} from "./bol-order-items";

const API = "https://api.bol.com";
const V10_JSON = "application/vnd.retailer.v10+json";

export type BolMcpFetch = typeof fetch;

import { retailerRead, type RequestOptions } from "./bol-transport.server";
export { retryAfterMs } from "./bol-transport.server";
export async function callBolMcpTool<T = unknown>(
  token: string,
  tool: string,
  args: Record<string, unknown> = {},
  fetchFn: BolMcpFetch = fetch,
  onLimited?: () => void,
  options: RequestOptions = {},
): Promise<T> {
  const req = buildBolMcpRequest(tool, args);
  return retailerRead(
    "MCP " + tool,
    (signal) =>
      fetchFn(`${API}${req.path}`, {
        method: req.method,
        redirect: "error",
        signal,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: V10_JSON,
          ...(req.body !== undefined ? { "Content-Type": V10_JSON } : {}),
          ...(req.headers ?? {}),
        },
        ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
      }),
    async (res) => {
      const text = await res.text();
      if (!text) return null as T;
      try {
        return JSON.parse(text) as T;
      } catch {
        if (["get_offer_export", "get_unpublished_offer_report"].includes(tool)) return text as T;
        throw new Error(`bol ${tool}: unexpected response format`);
      }
    },
    { ...options, limited: onLimited ?? options.limited },
  );
}

// Reading an already-issued label is separate from purchasing one.
export async function existingShippingLabel(
  token: string,
  shippingLabelId: string,
  fetchFn: BolMcpFetch = fetch,
) {
  if (!/^[a-zA-Z0-9-]{1,90}$/.test(shippingLabelId)) throw new Error("معرّف الملصق غير صالح");
  const req = buildBolMcpRequest("get_shipping_label", { shippingLabelId });
  return retailerRead(
    "shipping label",
    (signal) =>
      fetchFn(API + req.path, {
        signal,
        method: req.method,
        redirect: "error",
        headers: { Authorization: "Bearer " + token, Accept: "application/vnd.retailer.v10+pdf" },
      }),
    async (res) => {
      const limit = 8 * 1024 * 1024;
      if (Number(res.headers.get("content-length")) > limit) throw new Error("حجم الملصق كبير");
      const data = new Uint8Array(await res.arrayBuffer());
      if (data.length > limit || new TextDecoder().decode(data.subarray(0, 5)) !== "%PDF-")
        throw new Error("تعذّر التحقق من ملف الملصق");
      return data;
    },
  );
}

export type BolMcpRecord = {
  kind: "order" | "shipment" | "return" | "invoice";
  externalId: string;
  status: string | null;
  amountCents: number | null;
  occurredAt: string | null;
  raw: Record<string, unknown>;
};

export type BolMcpPull = {
  ordersComplete: boolean;
  retailer: Record<string, unknown> | null;
  invoiceRequests: { shipment: string; ref: string; state: string }[];
  records: BolMcpRecord[];
  inventory: Record<string, unknown>[];
  errors: string[];
  successful: string[];
  rateLimited: boolean;
};

// Never turn a truncated or malformed response into an apparent sale or cancellation.
function validOrder(order: ListedOrder) {
  return (
    !!order?.orderId &&
    Array.isArray(order.orderItems) &&
    order.orderItems.length > 0 &&
    order.orderItems.every((item) => {
      const { quantity, quantityShipped = 0, quantityCancelled = 0 } = item ?? {};
      return (
        typeof quantity === "number" &&
        Number.isSafeInteger(quantity) &&
        quantity > 0 &&
        Number.isSafeInteger(quantityShipped) &&
        quantityShipped >= 0 &&
        Number.isSafeInteger(quantityCancelled) &&
        quantityCancelled >= 0 &&
        quantityShipped + quantityCancelled <= quantity
      );
    })
  );
}

import {
  collectSourcePages,
  deliveredEvent,
  invoiceRows,
  invoiceWindows,
  normalizeInvoice,
  normalizeReturn,
  normalizeShipment,
  objectRow,
  sourceId,
  type SourceRow,
} from "./bol-records";
/**
 * Pull everything home reads, directly through the internal MCP read tools:
 * retailer identity, orders (list + detail for value/best-sellers),
 * shipments/labels, returns, invoices (six 31-day windows with a
 * period, a bare page param returned nothing), LVB inventory.
 * Each source is independent; a failing tool is reported, never fatal,
 * and nothing is ever written back to bol.
 */
export async function pullBolMcpReadonly(
  token: string,
  fetchFn: BolMcpFetch = fetch,
  knownOrderAmounts: Map<string, number> = new Map(),
  opts: {
    full?: boolean;
    invoiceRequests?: boolean;
    until?: number;
    now?: Date;
    knownShipments?: Map<string, SourceRow>;
    knownHeaders?: Map<string, SourceRow>;
    knownOpenIds?: Set<string>;
    knownDates?: Map<string, string>;
    /** Stored detail orderItems per order id. Without these, a sync
     * that skips detail (amount already known) upserted the LIST
     * payload over the stored DETAIL raw, erasing unitPrice/title —
     * best-sellers lost their values and ranks scrambled every run. */
    knownOrderItems?: Map<string, unknown[]>;
  } = {},
): Promise<BolMcpPull> {
  // Auto runs every minute: heavy/rare sources rotate instead of all
  // firing every run (that burst is what earned 429 + a 6-minute run).
  // Manual/connect runs pull everything.
  const now = opts.now ?? new Date();
  const minute = now.getMinutes();
  const full = opts.full ?? true;
  const want = {
    shipments: full || minute % 2 === 0,
    returns: full || minute % 2 === 1,
    invoices: full || minute % 15 === 0,
    inventory: full || minute % 15 === 7,
    invoice_requests: opts.invoiceRequests === true && (full || minute % 5 === 1),
  };
  const records: BolMcpRecord[] = [];
  const invoiceRequests: BolMcpPull["invoiceRequests"] = [];
  const inventory: Record<string, unknown>[] = [];
  const errors: string[] = [];
  let retailer: Record<string, unknown> | null = null;
  // Avoid exposing upstream payloads (including customer data) in run logs.
  const orderError = (source: string, error: unknown) => {
    const status = error instanceof Error ? error.message.match(/\[\d{3}\]/)?.[0] : null;
    errors.push("orders " + source + ": " + (status ?? "incomplete response"));
  };
  let rateLimited = false;
  const successful: string[] = [];
  const call = <T>(tool: string, args?: Record<string, unknown>) =>
    callBolMcpTool<T>(
      token,
      tool,
      args,
      fetchFn,
      () => {
        rateLimited = true;
      },
      { until: opts.until },
    );

  const readAll = async (tool: string, key: string, identity: (row: SourceRow) => string) => {
    const rows = new Map<string, SourceRow>();
    for (const fulfilmentMethod of ["FBR", "FBB"]) {
      const result = await collectSourcePages(
        key,
        (page) => call(tool, { page, fulfilmentMethod }),
        identity,
      );
      for (const row of result) rows.set(identity(row), row);
    }
    return [...rows.values()];
  };
  const sources: [string, () => Promise<void>][] = [
    [
      "retailer",
      async () => {
        const row = objectRow(await call("get_retailer_information"));
        if (!row["retailerId"] && !row["displayName"]) throw new Error("Missing retailer identity");
        retailer = row;
      },
    ],
    [
      "orders",
      async () => {
        const startErrors = errors.length;
        const listed: { order: ListedOrder; status: OrderListStatus }[] = [];
        const open = new Set<string>();
        let openComplete = false;
        // CANCELLED is not a v10 listing status. Read cancellations on
        // ALL and inspect line quantities, including mixed-status orders.
        for (const status of ["OPEN", "SHIPPED", "ALL"] as const) {
          try {
            const visited = new Set<string>();
            for (let page = 1; ; page++) {
              if (page > 200) throw new Error("Page limit reached");
              const result = await call<{ orders?: ListedOrder[] }>("list_orders", {
                page,
                status,
                fulfilmentMethod: "ALL",
              });
              if (!Array.isArray(result?.orders)) throw new Error("Missing orders array");
              const orders = result.orders;
              const signature = JSON.stringify(orders.map((o) => o?.orderId));
              if (visited.has(signature)) throw new Error("Repeated page");
              visited.add(signature);
              for (const order of orders) {
                if (!validOrder(order)) {
                  orderError(status, new Error("Incomplete order"));
                  continue;
                }
                listed.push({ order, status });
                if (status === "OPEN") open.add(String(order.orderId));
              }
              if (orders.length < 50) break;
            }
            if (status === "OPEN") openComplete = errors.length === startErrors;
          } catch (error) {
            orderError(status, error);
            if (rateLimited || errors.at(-1)?.includes("[429]")) break;
          }
        }
        const unique = groupOrderPages(listed);
        const seen = new Set(unique.map((o) => o.orderId));
        // An order can age out of the list. Only a fresh detail may
        // close it. Absence, timeouts and failed pages never cancel it.
        const missing = openComplete
          ? [...(opts.knownOpenIds ?? [])].filter((id) => !seen.has(id))
          : [];
        const known = (id: string) => (opts.knownOrderItems?.get(id) ?? []) as BolOrderItem[];
        // A stored order total is not evidence that the unit amounts
        // survived an earlier list-only refresh. Repair those lines too.
        const need = unique.filter(
          (o) =>
            bolOrderAmountCents(mergeOrderItems(known(o.orderId), o.orderItems ?? [], false)) ==
            null,
        );
        const detailIds = [
          ...missing.slice(0, 10),
          ...need.map((o) => o.orderId),
          ...missing.slice(10),
        ].slice(0, 50);
        if (missing.length + need.length > detailIds.length)
          errors.push(
            "orders: " +
              (missing.length + need.length - detailIds.length) +
              " تفاصيل بانتظار الدفعة التالية",
          );
        const detailed = new Map<string, ListedOrder>();
        for (let i = 0; i < detailIds.length; i += 2) {
          if (rateLimited) break;
          if (opts.until != null && Date.now() >= opts.until) {
            errors.push("orders: انتهت مهلة التفاصيل");
            break;
          }
          await Promise.all(
            detailIds.slice(i, i + 2).map(async (id) => {
              try {
                const order = await call<ListedOrder>("get_order", { orderId: id });
                if (!validOrder(order) || String(order.orderId) !== id)
                  throw new Error("Invalid order detail");
                detailed.set(id, order);
                if (!seen.has(id)) unique.push(order);
              } catch (e) {
                orderError("get_order", e);
              }
            }),
          );
        }
        for (const o of unique) {
          const id = String(o.orderId);
          const detail = detailed.get(id);
          // Fresh detail wins. Keep historical unit prices/title only for
          // matching lines; cancelled and shipped quantities stay current.
          let items = mergeOrderItems(known(id), o.orderItems ?? [], true);
          if (detail) items = mergeOrderItems(items, detail.orderItems ?? [], false);
          if (!items.length) {
            errors.push("orders: missing line details");
            continue;
          }
          if (!openComplete && opts.knownOpenIds?.has(id) && !detail && !open.has(id)) continue;
          const raw = orderObservation(opts.knownHeaders?.get(id), o, detail, items);
          raw.orderPlacedDateTime ??= opts.knownDates?.get(id) ?? null;
          if (!raw.orderPlacedDateTime || !Number.isFinite(Date.parse(raw.orderPlacedDateTime))) {
            errors.push("orders: missing order date");
            continue;
          }
          const amount = bolOrderAmountCents(items);
          if (amount == null && !errors.some((e) => e.startsWith("orders: ")))
            errors.push("orders: مبالغ بعض البنود غير مثبتة");
          const status = orderState(items);
          records.push({
            kind: "order",
            externalId: id,
            status,
            amountCents:
              amount ??
              (items.some((i) => i.quantityCancelled) ? null : (knownOrderAmounts.get(id) ?? null)),
            occurredAt: raw.orderPlacedDateTime,
            raw,
          });
        }
      },
    ],
    [
      "shipments",
      async () => {
        const rows = await readAll("list_shipments", "shipments", (r) =>
          sourceId(r["shipmentId"] ?? r["id"]),
        );
        const pending: { entry: BolMcpRecord; age: number }[] = [];
        for (const row of rows) {
          const id = sourceId(row["shipmentId"] ?? row["id"]);
          const stored = opts.knownShipments?.get(id);
          const entry: BolMcpRecord = normalizeShipment(row, stored);
          records.push(entry);
          const tracking = objectRow(entry.raw["transport"]);
          const time = Date.parse(String(entry.raw["_detailAt"] ?? ""));
          const closed =
            Array.isArray(tracking["transportEvents"]) &&
            tracking["transportEvents"].some((e) => deliveredEvent(e?.eventCode));
          if (
            !closed &&
            tracking["transportId"] != null &&
            (!Number.isFinite(time) || time < now.getTime() - 30 * 60000)
          )
            pending.push({ entry, age: Number.isFinite(time) ? time : 0 });
        }
        pending.sort((a, b) => a.age - b.age);
        const batch = pending.slice(0, 20);
        for (const { entry } of batch) {
          try {
            const details = objectRow(await call("get_shipment", { shipmentId: entry.externalId }));
            if (String(details["shipmentId"]) !== entry.externalId || !details["transport"])
              throw new Error("Missing shipment detail");
            Object.assign(
              entry,
              normalizeShipment(
                { ...entry.raw, ...details, _detailAt: now.toISOString() },
                entry.raw,
              ),
            );
          } catch (e) {
            errors.push("tracking: " + (e instanceof Error ? e.message : "unavailable"));
            if (rateLimited) break;
          }
        }
        if (pending.length > batch.length)
          errors.push("tracking: " + (pending.length - batch.length) + " تفاصيل قيد التحديث");
        else if (!errors.some((x) => x.startsWith("tracking:"))) successful.push("tracking");
      },
    ],
    [
      "returns",
      async () => {
        const rows = await readAll("list_returns", "returns", (r) =>
          sourceId(r["returnId"] ?? r["id"]),
        );
        records.push(...rows.map(normalizeReturn));
      },
    ],
    [
      "invoices",
      async () => {
        const all = new Map<string, BolMcpRecord>();
        for (const window of invoiceWindows(now)) {
          const page = await call("list_invoices", window);
          for (const entry of invoiceRows(page)) {
            const normalized = normalizeInvoice(entry);
            if (!all.has(normalized.externalId)) all.set(normalized.externalId, normalized);
          }
        }
        // Never promote a partial six-window read as complete.
        records.push(...all.values());
      },
    ],
    [
      "invoice_requests",
      async () => {
        const rows = await collectSourcePages(
          "invoiceRequests",
          (page) => call("get_invoice_requests", { page, state: "ALL" }),
          (r) => sourceId(r["shipmentId"]),
        );
        invoiceRequests.push(
          ...rows.map((r) => ({
            shipment: sourceId(r["shipmentId"]),
            ref: sourceId(r["orderId"]),
            state: sourceId(r["status"]),
          })),
        );
      },
    ],
    [
      "inventory",
      async () => {
        const rows = await collectSourcePages(
          "inventory",
          (page) => call("get_inventory", { page }),
          (r) => sourceId(r["ean"]) + ":" + String(r["bsku"] ?? ""),
        );
        inventory.push(...rows);
      },
    ],
  ];

  // Sequential, orders first: parallel sources burst past bol's rate
  // limit (429 live). Each source still independent — a failure is
  // reported and the rest still pull, records already stored stay.
  sources.unshift(...sources.splice(1, 1));
  for (const [name, run] of sources) {
    if (name in want && !want[name as keyof typeof want]) continue;
    if (rateLimited || (opts.until != null && Date.now() >= opts.until)) {
      errors.push(name + ": تأجّل المصدر لباقي مهلة التحديث أو حد النداءات");
      continue;
    }
    try {
      const count = errors.length;
      await run();
      if (
        count === errors.length ||
        (name === "shipments" && errors.slice(count).every((e) => e.startsWith("tracking:")))
      )
        successful.push(name);
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return {
    retailer,
    records,
    inventory,
    invoiceRequests,
    errors,
    successful,
    rateLimited,
    ordersComplete: successful.includes("orders"),
  };
}
